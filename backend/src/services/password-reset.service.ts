import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  RESET_CODE_LENGTH,
  type ForgotPasswordResponse,
  type VerifyResetCodeResponse,
} from '@ro-wise/shared';
import { env } from '../config/env.ts';
import { withTransaction } from '../config/database.ts';
import type { RequestContext } from '../models/common.model.ts';
import * as passwordResetRepository from '../repositories/password-reset.repository.ts';
import * as tokenRepository from '../repositories/token.repository.ts';
import * as userRepository from '../repositories/user.repository.ts';
import { AppError } from '../utils/errors.ts';
import { hashPassword } from '../utils/password.ts';
import { assertPasswordAcceptable } from '../utils/password-strength.ts';
import { clientIp } from '../utils/request.ts';
import { writeAudit } from './audit.service.ts';
import { passwordChangedEmail, resetCodeEmail, sendInBackground } from './mail.service.ts';

/**
 * Self-service password recovery: e-mail → one-time code → reset token → new password.
 *
 * Defences, in order of the attack they stop:
 *   • enumeration      identical response, status and timing for unknown, inactive and
 *                      throttled addresses; e-mail is sent in the background
 *   • code guessing    6 digits from a CSPRNG, HMAC-stored, 5 attempts then dead,
 *                      10-minute life, per-IP rate limit on the verify endpoint
 *   • code flooding    60 s resend cooldown and 5 codes per account per hour
 *   • replay           a new code invalidates older ones; the reset token is single-use
 *                      (consumed in the same UPDATE that checks it) and short-lived
 *   • takeover aftermath  every session is revoked, the user is e-mailed, old access
 *                      tokens die (authenticate checks iat against password_changed_at)
 */

const GENERIC_REQUEST_MESSAGE =
  'If that e-mail belongs to an RO-Wise account, a verification code is on its way. Check your inbox.';
const GENERIC_CODE_ERROR = 'That code is incorrect or has expired. Check the e-mail or request a new code.';

/** HMAC rather than a bare hash: a leaked table cannot be brute-forced offline (10⁶ codes) without the key. */
const codeKey = createHash('sha256').update(`ro-wise:reset-code:${env.JWT_ACCESS_SECRET}`).digest();
const hmac = (value: string) => createHmac('sha256', codeKey).update(value).digest('hex');
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

function generateCode(): string {
  return String(randomInt(0, 10 ** RESET_CODE_LENGTH)).padStart(RESET_CODE_LENGTH, '0');
}

function genericResponse(): ForgotPasswordResponse {
  return {
    message: GENERIC_REQUEST_MESSAGE,
    resendAfterSeconds: env.RESET_CODE_RESEND_SECONDS,
    expiresInSeconds: env.RESET_CODE_TTL_MINUTES * 60,
  };
}

const invalidCode = () => new AppError({ status: 400, code: 'INVALID_CODE', message: GENERIC_CODE_ERROR });

/* ── step 1: request a code ──────────────────────────────────────────────── */

export async function requestReset(email: string, context: RequestContext): Promise<ForgotPasswordResponse> {
  const user = await userRepository.findUserByEmail(email);
  const ip = clientIp(context.ip);

  if (!user || user.status !== 'active') {
    // Same work shape as the real path (one HMAC), same answer.
    hmac(generateCode());
    await writeAudit({
      action: 'auth.reset_requested_unknown',
      entityType: 'user',
      ip,
      userAgent: context.userAgent ?? null,
      metadata: { email },
    });
    return genericResponse();
  }

  const last = await passwordResetRepository.latestRequestAt(user.id);
  const inCooldown = last !== null && Date.now() - last.getTime() < env.RESET_CODE_RESEND_SECONDS * 1000;
  const overQuota = (await passwordResetRepository.countRecentRequests(user.id, 60)) >= env.RESET_REQUESTS_PER_HOUR;

  if (inCooldown || overQuota) {
    await writeAudit({
      userId: user.id,
      action: 'auth.reset_throttled',
      entityType: 'user',
      entityId: user.id,
      ip,
      userAgent: context.userAgent ?? null,
      metadata: { reason: inCooldown ? 'cooldown' : 'hourly_quota' },
    });
    return genericResponse();
  }

  const code = generateCode();
  await passwordResetRepository.invalidateOpenRequests(user.id);
  await passwordResetRepository.createRequest({
    userId: user.id,
    codeHash: hmac(code),
    expiresAt: new Date(Date.now() + env.RESET_CODE_TTL_MINUTES * 60_000),
    ip,
    userAgent: context.userAgent ?? null,
  });

  sendInBackground(
    resetCodeEmail({ fullName: user.full_name, email: user.email, code, minutes: env.RESET_CODE_TTL_MINUTES, ip })
  );

  await writeAudit({
    userId: user.id,
    action: 'auth.reset_requested',
    entityType: 'user',
    entityId: user.id,
    ip,
    userAgent: context.userAgent ?? null,
  });

  return genericResponse();
}

/* ── step 2: verify the code ─────────────────────────────────────────────── */

export async function verifyCode(email: string, code: string, context: RequestContext): Promise<VerifyResetCodeResponse> {
  const ip = clientIp(context.ip);
  const user = await userRepository.findUserByEmail(email);
  const request = user && user.status === 'active' ? await passwordResetRepository.findLiveRequest(user.id) : null;

  if (!user || !request) {
    safeEqualHex(hmac(code), hmac(generateCode())); // keep timing comparable
    throw invalidCode();
  }

  if (request.attempts >= env.RESET_CODE_MAX_ATTEMPTS) {
    await passwordResetRepository.invalidateRequest(request.id);
    throw invalidCode();
  }

  if (!safeEqualHex(hmac(code), request.code_hash)) {
    const attempts = await passwordResetRepository.recordFailedAttempt(request.id);
    if (attempts >= env.RESET_CODE_MAX_ATTEMPTS) await passwordResetRepository.invalidateRequest(request.id);
    await writeAudit({
      userId: user.id,
      action: 'auth.reset_code_failed',
      entityType: 'user',
      entityId: user.id,
      ip,
      userAgent: context.userAgent ?? null,
      metadata: { attempts, exhausted: attempts >= env.RESET_CODE_MAX_ATTEMPTS },
    });
    throw invalidCode();
  }

  const resetToken = randomBytes(32).toString('base64url');
  const expiresInSeconds = env.RESET_CODE_TTL_MINUTES * 60;
  await passwordResetRepository.markVerified(request.id, sha256(resetToken), new Date(Date.now() + expiresInSeconds * 1000));

  await writeAudit({
    userId: user.id,
    action: 'auth.reset_code_verified',
    entityType: 'user',
    entityId: user.id,
    ip,
    userAgent: context.userAgent ?? null,
  });

  return { resetToken, expiresInSeconds };
}

/* ── step 3: set the new password ────────────────────────────────────────── */

export async function resetPassword(resetToken: string, newPassword: string, context: RequestContext): Promise<void> {
  const ip = clientIp(context.ip);
  const tokenHash = sha256(resetToken);

  // Validate before consuming, so a weak password does not burn the token…
  const preview = await withTransaction(async (client) => {
    const claimed = await passwordResetRepository.consumeByResetToken(tokenHash, client);
    if (!claimed) return null;
    const user = await userRepository.findUserById(claimed.user_id);
    if (!user || user.status !== 'active') return null;

    await assertPasswordAcceptable(newPassword, {
      email: user.email,
      fullName: user.full_name,
      previousHashes: [
        user.password_hash,
        ...(await passwordResetRepository.recentPasswordHashes(user.id, env.PASSWORD_HISTORY_DEPTH)),
      ],
    });
    return user;
    // …because any throw above rolls the consume back.
  });

  if (!preview) {
    throw new AppError({
      status: 400,
      code: 'TOKEN_INVALID',
      message: 'This reset session has expired or was already used. Start again from "Forgot password".',
    });
  }

  const passwordHash = await hashPassword(newPassword);
  await userRepository.updatePasswordHash(preview.id, passwordHash); // also clears temporary-password state
  await passwordResetRepository.rememberPassword(preview.id, preview.password_hash, env.PASSWORD_HISTORY_DEPTH);
  await passwordResetRepository.invalidateOpenRequests(preview.id);
  await userRepository.clearLoginLock(preview.id);
  const revokedSessions = await tokenRepository.revokeAllUserTokens(preview.id);

  await writeAudit({
    userId: preview.id,
    action: 'auth.password_reset',
    entityType: 'user',
    entityId: preview.id,
    ip,
    userAgent: context.userAgent ?? null,
    metadata: { revokedSessions },
  });

  sendInBackground(passwordChangedEmail({ fullName: preview.full_name, email: preview.email, when: new Date(), ip }));
}
