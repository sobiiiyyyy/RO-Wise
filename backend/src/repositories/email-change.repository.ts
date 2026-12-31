import { query } from '../config/database.ts';

/** Pending sign-in e-mail changes and the clean-up that follows one. SQL only. */

/** Stores the pending change, replacing any earlier one. False when the password changed meanwhile. */
export async function replaceRequest(input: {
  userId: string;
  passwordHash: string;
  challengeId: string;
  newEmail: string;
  codeHash: string;
  minutes: number;
}): Promise<boolean> {
  const result = await query(
    `INSERT INTO email_change_requests (user_id, challenge_id, new_email, code_hash, expires_at, password_changed_at)
     SELECT id, $3, $4, $5, now() + $6::int * interval '1 minute', password_changed_at FROM users
      WHERE id = $1 AND password_hash = $2 AND status = 'active' AND deleted_at IS NULL
     ON CONFLICT (user_id) DO UPDATE SET challenge_id = excluded.challenge_id, new_email = excluded.new_email,
       code_hash = excluded.code_hash, expires_at = excluded.expires_at,
       password_changed_at = excluded.password_changed_at, attempts = 0`,
    [input.userId, input.passwordHash, input.challengeId, input.newEmail, input.codeHash, input.minutes]
  );
  return result.rowCount === 1;
}

/** Counts the attempt and returns the new address when the code matches. */
export async function claimRequest(
  userId: string,
  challengeId: string,
  codeHash: string,
  maxAttempts: number
): Promise<string | null> {
  const result = await query<{ new_email: string; matches: boolean }>(
    `UPDATE email_change_requests c SET attempts = attempts + 1 FROM users u
      WHERE c.user_id = $1 AND c.challenge_id = $2 AND u.id = c.user_id
        AND c.expires_at > now() AND c.attempts < $4 AND c.password_changed_at = u.password_changed_at
      RETURNING c.new_email, c.code_hash = $3 AS matches`,
    [userId, challengeId, codeHash, maxAttempts]
  );
  const row = result.rows[0];
  return row?.matches ? row.new_email : null;
}

export async function updateEmail(userId: string, email: string): Promise<void> {
  await query('UPDATE users SET email = $2 WHERE id = $1', [userId, email]);
}

/** Codes already sent to the old mailbox must stop working the moment the address changes. */
export async function discardPendingCodes(userId: string): Promise<void> {
  await query('DELETE FROM login_codes WHERE user_id = $1', [userId]);
  await query('DELETE FROM email_change_requests WHERE user_id = $1', [userId]);
}
