import { randomUUID } from 'node:crypto';
import type { AuthUser, ChangePasswordInput, LoginInput } from '@ro-wise/shared';
import { permissionsFor, type Permission } from '@ro-wise/shared';
import { env } from '../../config/env.ts';
import { AppError, invalidCredentials, unauthenticated } from '../../config/errors.ts';
import { clientIp, writeAudit } from '../../lib/audit.ts';
import { decoyHash, hashPassword, verifyPassword } from '../../lib/password.ts';
import {
  accessTokenTtlSeconds,
  generateRefreshToken,
  hashRefreshToken,
  refreshTokenExpiry,
  signAccessToken,
} from '../../lib/tokens.ts';
import * as repository from './auth.repository.ts';

export interface RequestContext {
  ip?: string | undefined;
  userAgent?: string | undefined;
}

export interface Principal {
  userId: string;
  email: string;
  fullName: string;
  globalRole: AuthUser['globalRole'];
  permissions: Permission[];
  plantIds: string[];
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

/* ── principal ────────────────────────────────────────────────────────────── */

/**
 * Loads the effective identity for a user: global role plus per-plant roles,
 * collapsed into a flat permission list.
 *
 * This runs on every authenticated request. It is one indexed query against
 * plant_members plus the user row; caching is deliberately avoided at this stage
 * because correctness beats a millisecond here, and a stale permission cache is a
 * security bug rather than a performance win.
 */
export async function loadPrincipal(userId: string): Promise<Principal | null> {
  const user = await repository.findUserById(userId);
  if (!user || user.status !== 'active') return null;

  const memberships = await repository.findMemberships(userId);

  return {
    userId: user.id,
    email: user.email,
    fullName: user.full_name,
    globalRole: user.global_role,
    permissions: permissionsFor(
      user.global_role,
      memberships.map((membership) => membership.role)
    ),
    plantIds: memberships.map((membership) => membership.plantId),
  };
}

async function toAuthUser(userId: string): Promise<AuthUser> {
  const user = await repository.findUserById(userId);
  if (!user) throw unauthenticated('User no longer exists');

  const memberships = await repository.findMemberships(userId);

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    globalRole: user.global_role,
    status: user.status,
    permissions: permissionsFor(
      user.global_role,
      memberships.map((membership) => membership.role)
    ),
    plants: memberships,
    lastLoginAt: user.last_login_at ? user.last_login_at.toISOString() : null,
  };
}

/* ── bootstrap ────────────────────────────────────────────────────────────── */

/**
 * Creates the first super administrator.
 *
 * Only possible while the users table is empty: an install-time endpoint that stays
 * open is a permanent privilege-escalation hole, so it closes itself the moment it
 * has done its job.
 */
export async function bootstrap(
  input: { email: string; fullName: string; password: string },
  context: RequestContext
): Promise<AuthUser> {
  if ((await repository.countUsers()) > 0) {
    throw new AppError({
      status: 409,
      code: 'CONFLICT',
      message: 'This instance has already been initialised',
    });
  }

  const passwordHash = await hashPassword(input.password);
  const created = await repository.createUser({
    email: input.email,
    passwordHash,
    fullName: input.fullName,
    globalRole: 'super_admin',
  });

  await writeAudit({
    userId: created.id,
    action: 'auth.bootstrap',
    entityType: 'user',
    entityId: created.id,
    ip: clientIp(context.ip),
    userAgent: context.userAgent ?? null,
  });

  return toAuthUser(created.id);
}

/* ── login ────────────────────────────────────────────────────────────────── */

export async function login(
  input: LoginInput,
  context: RequestContext
): Promise<{ tokens: SessionTokens; user: AuthUser }> {
  const user = await repository.findUserByEmail(input.email);

  // Unknown e-mail: burn the same CPU time as a real verification, then fail with
  // the same error as a wrong password so the endpoint cannot be used to discover
  // which addresses have accounts.
  if (!user) {
    await verifyPassword(await decoyHash(), input.password);
    await writeAudit({
      action: 'auth.login_failed',
      entityType: 'user',
      ip: clientIp(context.ip),
      userAgent: context.userAgent ?? null,
      metadata: { reason: 'unknown_email', email: input.email },
    });
    throw invalidCredentials('E-mail or password is incorrect');
  }

  if (user.locked_until && user.locked_until.getTime() > Date.now()) {
    const retryAfterSeconds = Math.ceil((user.locked_until.getTime() - Date.now()) / 1000);
    await writeAudit({
      userId: user.id,
      action: 'auth.login_blocked',
      entityType: 'user',
      entityId: user.id,
      ip: clientIp(context.ip),
      userAgent: context.userAgent ?? null,
      metadata: { retryAfterSeconds },
    });
    throw new AppError({
      status: 423,
      code: 'ACCOUNT_LOCKED',
      message: 'Account is temporarily locked after repeated failed sign-ins',
      details: { retryAfterSeconds },
    });
  }

  const passwordMatches = await verifyPassword(user.password_hash, input.password);

  if (!passwordMatches) {
    const { failedAttempts, lockedUntil } = await repository.recordLoginFailure(
      user.id,
      env.LOGIN_MAX_ATTEMPTS,
      env.LOGIN_LOCK_MINUTES
    );
    await writeAudit({
      userId: user.id,
      action: 'auth.login_failed',
      entityType: 'user',
      entityId: user.id,
      ip: clientIp(context.ip),
      userAgent: context.userAgent ?? null,
      metadata: { reason: 'bad_password', failedAttempts },
    });

    if (lockedUntil && lockedUntil.getTime() > Date.now()) {
      throw new AppError({
        status: 423,
        code: 'ACCOUNT_LOCKED',
        message: `Account locked for ${env.LOGIN_LOCK_MINUTES} minutes after ${env.LOGIN_MAX_ATTEMPTS} failed attempts`,
        details: {
          retryAfterSeconds: Math.ceil((lockedUntil.getTime() - Date.now()) / 1000),
        },
      });
    }

    throw invalidCredentials('E-mail or password is incorrect');
  }

  if (user.status !== 'active') {
    throw new AppError({
      status: 403,
      code: 'ACCOUNT_INACTIVE',
      message: 'This account has been deactivated',
    });
  }

  await repository.recordLoginSuccess(user.id);

  const tokens = await issueSession(user.id, user.email, user.global_role, context);

  await writeAudit({
    userId: user.id,
    action: 'auth.login',
    entityType: 'user',
    entityId: user.id,
    ip: clientIp(context.ip),
    userAgent: context.userAgent ?? null,
  });

  return { tokens, user: await toAuthUser(user.id) };
}

/** Issues an access token and starts a brand-new refresh family. */
async function issueSession(
  userId: string,
  email: string,
  role: AuthUser['globalRole'],
  context: RequestContext
): Promise<SessionTokens> {
  const accessToken = await signAccessToken({ subject: userId, email, role });
  const refreshToken = generateRefreshToken();
  const familyId = randomUUID();

  await repository.insertRefreshToken({
    userId,
    tokenHash: hashRefreshToken(refreshToken),
    familyId,
    expiresAt: refreshTokenExpiry(),
    ip: clientIp(context.ip),
    userAgent: context.userAgent ?? null,
  });

  return { accessToken, refreshToken, expiresIn: accessTokenTtlSeconds() };
}

/* ── refresh (rotation + replay detection) ────────────────────────────────── */

export async function refresh(
  rawRefreshToken: string,
  context: RequestContext
): Promise<{ tokens: SessionTokens; user: AuthUser }> {
  const tokenHash = hashRefreshToken(rawRefreshToken);
  const stored = await repository.findRefreshToken(tokenHash);

  if (!stored) {
    throw new AppError({
      status: 401,
      code: 'TOKEN_INVALID',
      message: 'Session is no longer valid',
    });
  }

  // A rotated token being presented again means the value leaked: someone has a
  // copy of a token that the legitimate client already exchanged. Kill the whole
  // chain so both parties are forced to sign in again.
  if (stored.revoked_at) {
    const revoked = await repository.revokeTokenFamily(stored.family_id);
    await writeAudit({
      userId: stored.user_id,
      action: 'auth.refresh_reuse',
      entityType: 'refresh_token',
      entityId: stored.id,
      ip: clientIp(context.ip),
      userAgent: context.userAgent ?? null,
      metadata: { familyId: stored.family_id, revokedTokens: revoked },
    });
    throw new AppError({
      status: 401,
      code: 'REFRESH_TOKEN_REUSED',
      message: 'Session was already used — all sessions have been terminated',
    });
  }

  if (stored.expires_at.getTime() <= Date.now()) {
    await repository.revokeRefreshToken(stored.id);
    throw new AppError({
      status: 401,
      code: 'TOKEN_EXPIRED',
      message: 'Session has expired, please sign in again',
    });
  }

  const user = await repository.findUserById(stored.user_id);
  if (!user || user.status !== 'active') {
    await repository.revokeTokenFamily(stored.family_id);
    throw unauthenticated('User is no longer active');
  }

  // Rotate: the presented token dies, a successor joins the same family.
  const nextRefreshToken = generateRefreshToken();
  const inserted = await repository.insertRefreshToken({
    userId: user.id,
    tokenHash: hashRefreshToken(nextRefreshToken),
    familyId: stored.family_id,
    expiresAt: refreshTokenExpiry(),
    ip: clientIp(context.ip),
    userAgent: context.userAgent ?? null,
  });
  await repository.revokeRefreshToken(stored.id, inserted.id);

  const accessToken = await signAccessToken({
    subject: user.id,
    email: user.email,
    role: user.global_role,
  });

  return {
    tokens: {
      accessToken,
      refreshToken: nextRefreshToken,
      expiresIn: accessTokenTtlSeconds(),
    },
    user: await toAuthUser(user.id),
  };
}

/* ── logout / me / password ───────────────────────────────────────────────── */

export async function logout(rawRefreshToken: string | undefined, userId: string | null): Promise<void> {
  if (rawRefreshToken) {
    const stored = await repository.findRefreshToken(hashRefreshToken(rawRefreshToken));
    if (stored) await repository.revokeTokenFamily(stored.family_id);
  }

  if (userId) {
    await writeAudit({
      userId,
      action: 'auth.logout',
      entityType: 'user',
      entityId: userId,
    });
  }
}

export async function me(userId: string): Promise<AuthUser> {
  return toAuthUser(userId);
}

export async function changePassword(
  userId: string,
  input: ChangePasswordInput,
  context: RequestContext
): Promise<{ revokedSessions: number }> {
  const user = await repository.findUserById(userId);
  if (!user) throw unauthenticated('User no longer exists');

  const matches = await verifyPassword(user.password_hash, input.currentPassword);
  if (!matches) {
    await writeAudit({
      userId,
      action: 'auth.password_change_failed',
      entityType: 'user',
      entityId: userId,
      ip: clientIp(context.ip),
      userAgent: context.userAgent ?? null,
    });
    throw new AppError({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'Current password is incorrect',
    });
  }

  const passwordHash = await hashPassword(input.newPassword);
  await repository.updatePasswordHash(userId, passwordHash);

  // A password change must end every other session: otherwise an attacker holding
  // a stolen refresh token keeps access after the victim "secured" the account.
  const revokedSessions = await repository.revokeAllUserTokens(userId);
  await repository.clearLoginLock(userId);

  await writeAudit({
    userId,
    action: 'auth.password_changed',
    entityType: 'user',
    entityId: userId,
    ip: clientIp(context.ip),
    userAgent: context.userAgent ?? null,
    metadata: { revokedSessions },
  });

  return { revokedSessions };
}
