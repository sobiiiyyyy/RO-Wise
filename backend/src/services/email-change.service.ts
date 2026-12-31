import { createHmac, randomInt, randomUUID } from 'node:crypto';
import type { EmailChangeChallenge, RequestEmailChangeInput, VerifyEmailChangeInput } from '@ro-wise/shared';
import { withTransaction } from '../config/database.ts';
import { env } from '../config/env.ts';
import type { Actor } from '../models/common.model.ts';
import * as adminUserRepository from '../repositories/admin-user.repository.ts';
import * as emailChangeRepository from '../repositories/email-change.repository.ts';
import * as passwordResetRepository from '../repositories/password-reset.repository.ts';
import * as tokenRepository from '../repositories/token.repository.ts';
import * as userRepository from '../repositories/user.repository.ts';
import { assertPermission } from '../utils/authorization.ts';
import { AppError, badRequest, conflict, unauthenticated } from '../utils/errors.ts';
import { verifyPassword } from '../utils/password.ts';
import { writeAudit } from './audit.service.ts';
import { emailChangeCodeEmail, emailChangedEmail, localDemoMail, sendInBackground, sendMail } from './mail.service.ts';

/**
 * Changing the address an account signs in with.
 *
 *   • own account    current password + a code sent to the NEW address, because sign-in
 *                    codes go there and a typing mistake would lock the owner out
 *   • other accounts done directly by a super administrator (user.service)
 *
 * Either way every session ends, codes sent to the old mailbox stop working, and the
 * old address is told about the change.
 */

const hashCode = (id: string, code: string) =>
  createHmac('sha256', env.JWT_ACCESS_SECRET).update(`email-change:${id}:${code}`).digest('hex');

export async function requestOwnEmailChange(actor: Actor, input: RequestEmailChangeInput): Promise<EmailChangeChallenge> {
  assertPermission(actor, 'user:manage');
  const user = await userRepository.findUserById(actor.userId);
  if (!user) throw unauthenticated('User no longer exists');

  if (!(await verifyPassword(user.password_hash, input.currentPassword))) {
    await writeAudit({ userId: user.id, action: 'user.email_change_failed', entityType: 'user', entityId: user.id });
    throw badRequest('Current password is incorrect', [{ path: 'currentPassword', message: 'Current password is incorrect' }]);
  }
  if (input.newEmail === user.email.toLowerCase()) throw conflict('That is already your e-mail address');
  if (await adminUserRepository.emailExists(input.newEmail)) {
    throw conflict(`An account with ${input.newEmail} already exists`);
  }

  const challengeId = randomUUID();
  const code = String(randomInt(1_000_000)).padStart(6, '0');
  const minutes = env.RESET_CODE_TTL_MINUTES;
  const stored = await emailChangeRepository.replaceRequest({
    userId: user.id, passwordHash: user.password_hash, challengeId, newEmail: input.newEmail,
    codeHash: hashCode(challengeId, code), minutes,
  });
  if (!stored) throw conflict('Your account changed. Sign in again.');

  const outcome = await sendMail(emailChangeCodeEmail({ fullName: user.full_name, email: input.newEmail, code, minutes }));
  if (outcome.status !== 'sent') {
    throw new AppError({
      status: 503,
      code: 'DEPENDENCY_UNAVAILABLE',
      message: `The code could not be sent to ${input.newEmail}. Check the address and the server mail settings.`,
    });
  }
  return { challengeId, newEmail: input.newEmail, delivery: localDemoMail(input.newEmail) ? 'local' : 'email' };
}

export async function confirmOwnEmailChange(actor: Actor, input: VerifyEmailChangeInput): Promise<{ email: string }> {
  assertPermission(actor, 'user:manage');
  const changed = await withTransaction(async (client) => {
    await client.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');
    const user = await userRepository.findUserById(actor.userId);
    if (!user) throw unauthenticated('User no longer exists');
    const newEmail = await emailChangeRepository.claimRequest(
      user.id, input.challengeId, hashCode(input.challengeId, input.code), env.RESET_CODE_MAX_ATTEMPTS
    );
    // Returned, not thrown: throwing would roll back the attempt counter.
    if (!newEmail) return null;
    if (await adminUserRepository.emailExists(newEmail)) throw conflict(`An account with ${newEmail} already exists`);
    await applyEmailChange(actor.userId, { id: user.id, email: user.email }, newEmail);
    return { fullName: user.full_name, oldEmail: user.email, newEmail };
  });
  if (!changed) {
    throw new AppError({ status: 400, code: 'INVALID_CODE', message: 'Incorrect or expired code. Try again or request a new code.' });
  }
  notifyEmailChange(changed);
  return { email: changed.newEmail };
}

/** Writes the new address and cuts off everything tied to the old one. Call inside a transaction. */
export async function applyEmailChange(actorId: string, user: { id: string; email: string }, newEmail: string): Promise<void> {
  await emailChangeRepository.updateEmail(user.id, newEmail);
  await emailChangeRepository.discardPendingCodes(user.id);
  await passwordResetRepository.invalidateOpenRequests(user.id);
  const revokedSessions = await tokenRepository.revokeAllUserTokens(user.id);
  await writeAudit({
    userId: actorId, action: 'user.email_changed', entityType: 'user', entityId: user.id,
    metadata: { from: user.email, to: newEmail, revokedSessions },
  });
}

/** Tells both mailboxes; the old one matters most, in case the change was not wanted. */
export function notifyEmailChange(change: { fullName: string; oldEmail: string; newEmail: string }): void {
  sendInBackground(emailChangedEmail({ ...change, to: change.oldEmail }));
  sendInBackground(emailChangedEmail({ ...change, to: change.newEmail }));
}
