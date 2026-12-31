import { withTransaction } from '../config/database.ts';
import { createHmac, randomInt, randomUUID } from 'node:crypto';
import type { LoginChallenge, VerifyLoginInput } from '@ro-wise/shared';
import * as loginCodes from '../repositories/login-code.repository.ts';
import { loginCodeEmail, sendMail, localDemoMail } from './mail.service.ts';
import type { AuthUser, ChangePasswordInput, LoginInput } from '@ro-wise/shared';
import { permissionsFor } from '@ro-wise/shared';
import { env } from '../config/env.ts';
import type { RequestContext } from '../models/common.model.ts';
import type { Principal, SessionTokens } from '../models/user.model.ts';
import * as tokenRepository from '../repositories/token.repository.ts';
import * as userRepository from '../repositories/user.repository.ts';
import { AppError, invalidCredentials, unauthenticated } from '../utils/errors.ts';
import { decoyHash, hashPassword, verifyPassword } from '../utils/password.ts';
import { clientIp } from '../utils/request.ts';
import {
  accessTokenTtlSeconds,
  generateRefreshToken,
  hashRefreshToken,
  refreshTokenExpiry,
  signAccessToken,
} from '../utils/tokens.ts';
import { writeAudit } from './audit.service.ts';
import { lockoutAlertEmail, passwordChangedEmail, sendInBackground } from './mail.service.ts';
import * as passwordResetRepository from '../repositories/password-reset.repository.ts';
import { assertPasswordAcceptable } from '../utils/password-strength.ts';

export type { Principal, RequestContext, SessionTokens };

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
  const user = await userRepository.findUserById(userId);
  if (!user || user.status !== 'active') return null;

  const memberships = await userRepository.findMemberships(userId);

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
    mustChangePassword: user.must_change_password,
    passwordChangedAt: user.password_changed_at,
  };
}

async function toAuthUser(userId: string): Promise<AuthUser> {
  const user = await userRepository.findUserById(userId);
  if (!user) throw unauthenticated('User no longer exists');

  const memberships = await userRepository.findMemberships(userId);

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
    mustChangePassword: user.must_change_password,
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
  return withTransaction(async (client) => {
    await client.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
    if ((await userRepository.countUsers()) > 0) {
      throw new AppError({
        status: 409,
        code: 'CONFLICT',
        message: 'This instance has already been initialised',
      });
    }

    await assertPasswordAcceptable(input.password, { email: input.email, fullName: input.fullName });
    const passwordHash = await hashPassword(input.password);
    const created = await userRepository.createUser({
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
  });
}

/* ── login ────────────────────────────────────────────────────────────────── */

export async function login(
  input: LoginInput,
  context: RequestContext
): Promise<LoginChallenge> {
  const user = await userRepository.findUserByEmail(input.email);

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
    const { failedAttempts, lockedUntil } = await userRepository.recordLoginFailure(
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
      // Tell the owner the moment the lock engages, not on every later attempt.
      if (failedAttempts === env.LOGIN_MAX_ATTEMPTS) {
        sendInBackground(
          lockoutAlertEmail({
            fullName: user.full_name,
            email: user.email,
            minutes: env.LOGIN_LOCK_MINUTES,
            ip: clientIp(context.ip),
          })
        );
      }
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

  // A temporary password is single-purpose and short-lived.
  if (
    user.must_change_password &&
    user.temp_password_expires_at &&
    user.temp_password_expires_at.getTime() <= Date.now()
  ) {
    await writeAudit({
      userId: user.id,
      action: 'auth.login_blocked',
      entityType: 'user',
      entityId: user.id,
      ip: clientIp(context.ip),
      userAgent: context.userAgent ?? null,
      metadata: { reason: 'temporary_password_expired' },
    });
    throw new AppError({
      status: 401,
      code: 'CREDENTIALS_EXPIRED',
      message: 'Your temporary password has expired. Ask an administrator to send new credentials.',
    });
  }

  const challengeId = randomUUID();
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  const stored = await loginCodes.replaceCode(user.id, user.password_hash, challengeId, loginCodeHash(challengeId, code), env.RESET_CODE_TTL_MINUTES);
  if (!stored) throw invalidCredentials('Account changed. Sign in again.');
  const delivered = await sendMail(
    loginCodeEmail({ fullName: user.full_name, email: user.email, code, minutes: env.RESET_CODE_TTL_MINUTES })
  );
  if (delivered.status !== 'sent') throw new AppError({
    status: 503, code: 'DEPENDENCY_UNAVAILABLE', message: 'The sign-in code could not be delivered. Check the server mail settings and try again.',
  });
  return { challengeId, delivery: localDemoMail(user.email) ? 'local' : 'email' };
}

function loginCodeHash(id: string, code: string) {
  return createHmac('sha256', env.JWT_ACCESS_SECRET).update(`login:${id}:${code}`).digest('hex');
}

export async function verifyLogin(input: VerifyLoginInput, context: RequestContext) {
  const session = await withTransaction(async client => {
    await client.query('SELECT id FROM users WHERE id = (SELECT user_id FROM login_codes WHERE challenge_id = $1) FOR UPDATE', [input.challengeId]);
    const userId = await loginCodes.claimCode(input.challengeId, loginCodeHash(input.challengeId, input.code), env.RESET_CODE_MAX_ATTEMPTS);
    const user = userId && await userRepository.findUserById(userId);
    if (!user || user.status !== 'active') return null;
    await userRepository.recordLoginSuccess(user.id);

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
  });
  if (!session) throw new AppError({ status: 401, code: 'INVALID_CODE', message: 'Incorrect or expired code. Try again or request a new code.' });
  return session;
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

  await tokenRepository.insertRefreshToken({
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
  const stored = await tokenRepository.findRefreshToken(tokenHash);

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
    const revoked = await tokenRepository.revokeTokenFamily(stored.family_id);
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
    await tokenRepository.revokeRefreshToken(stored.id);
    throw new AppError({
      status: 401,
      code: 'TOKEN_EXPIRED',
      message: 'Session has expired, please sign in again',
    });
  }

  // Server-side session limits. The browser signs an idle user out after 10 minutes;
  // these make sure a copied refresh token cannot outlive that by much, or forever.
  const idleMs = Date.now() - stored.created_at.getTime();
  const startedAt = await tokenRepository.familyStartedAt(stored.family_id);
  const ageMs = startedAt ? Date.now() - startedAt.getTime() : 0;
  if (idleMs > env.SESSION_IDLE_MINUTES * 60_000 || ageMs > env.SESSION_ABSOLUTE_HOURS * 3_600_000) {
    await tokenRepository.revokeTokenFamily(stored.family_id);
    await writeAudit({
      userId: stored.user_id,
      action: 'auth.session_timeout',
      entityType: 'refresh_token',
      entityId: stored.id,
      ip: clientIp(context.ip),
      userAgent: context.userAgent ?? null,
      metadata: { reason: idleMs > env.SESSION_IDLE_MINUTES * 60_000 ? 'idle' : 'absolute', familyId: stored.family_id },
    });
    throw new AppError({
      status: 401,
      code: 'SESSION_TIMEOUT',
      message: 'Your session timed out. Please sign in again.',
    });
  }

  const user = await userRepository.findUserById(stored.user_id);
  if (!user || user.status !== 'active') {
    await tokenRepository.revokeTokenFamily(stored.family_id);
    throw unauthenticated('User is no longer active');
  }

  // Rotate: the presented token dies, a successor joins the same family.
  const nextRefreshToken = generateRefreshToken();
  const rotated = await withTransaction(async client => {
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [user.id]);
    const current = await client.query('SELECT id FROM refresh_tokens WHERE id = $1 AND revoked_at IS NULL AND expires_at > now() FOR UPDATE', [stored.id]);
    if (!current.rowCount) {
      await tokenRepository.revokeTokenFamily(stored.family_id);
      return false;
    }
    const inserted = await tokenRepository.insertRefreshToken({
      userId: user.id,
      tokenHash: hashRefreshToken(nextRefreshToken),
      familyId: stored.family_id,
      expiresAt: refreshTokenExpiry(),
      ip: clientIp(context.ip),
      userAgent: context.userAgent ?? null,
    });
    await tokenRepository.revokeRefreshToken(stored.id, inserted.id);
    return true;
  });
  if (!rotated) throw new AppError({ status: 401, code: 'REFRESH_TOKEN_REUSED', message: 'Session has ended. Sign in again.' });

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
    const stored = await tokenRepository.findRefreshToken(hashRefreshToken(rawRefreshToken));
    if (stored) await tokenRepository.revokeTokenFamily(stored.family_id);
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
  const user = await userRepository.findUserById(userId);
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

  await assertPasswordAcceptable(input.newPassword, {
    email: user.email,
    fullName: user.full_name,
    previousHashes: [
      user.password_hash,
      ...(await passwordResetRepository.recentPasswordHashes(userId, env.PASSWORD_HISTORY_DEPTH)),
    ],
  });

  const passwordHash = await hashPassword(input.newPassword);
  const revokedSessions = await withTransaction(async client => {
    const current = await client.query('SELECT id FROM users WHERE id = $1 AND password_hash = $2 FOR UPDATE', [userId, user.password_hash]);
    if (!current.rowCount) throw invalidCredentials('Password changed. Sign in again.');
    await userRepository.updatePasswordHash(userId, passwordHash);
    await passwordResetRepository.rememberPassword(userId, user.password_hash, env.PASSWORD_HISTORY_DEPTH);
    await passwordResetRepository.invalidateOpenRequests(userId);

    // A password change must end every other session: otherwise an attacker holding
    // a stolen refresh token keeps access after the victim "secured" the account.
    const revokedSessions = await tokenRepository.revokeAllUserTokens(userId);
    await userRepository.clearLoginLock(userId);

    await writeAudit({
      userId,
      action: 'auth.password_changed',
      entityType: 'user',
      entityId: userId,
      ip: clientIp(context.ip),
      userAgent: context.userAgent ?? null,
      metadata: { revokedSessions },
    });
    return revokedSessions;
  });

  sendInBackground(
    passwordChangedEmail({ fullName: user.full_name, email: user.email, when: new Date(), ip: clientIp(context.ip) })
  );

  return { revokedSessions };
}

/** "Sign out everywhere": ends every refresh family for the user. */
export async function logoutAll(userId: string, context: RequestContext): Promise<{ revokedSessions: number }> {
  const revokedSessions = await tokenRepository.revokeAllUserTokens(userId);
  await writeAudit({
    userId,
    action: 'auth.logout_all',
    entityType: 'user',
    entityId: userId,
    ip: clientIp(context.ip),
    userAgent: context.userAgent ?? null,
    metadata: { revokedSessions },
  });
  return { revokedSessions };
}
