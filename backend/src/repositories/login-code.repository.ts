import { query, withTransaction } from '../config/database.ts';

export async function replaceCode(userId: string, passwordHash: string, id: string, hash: string, minutes: number) {
  const result = await query(
    `INSERT INTO login_codes (user_id, challenge_id, code_hash, expires_at, password_changed_at)
     SELECT id, $3, $4, now() + $5::int * interval '1 minute', password_changed_at FROM users
     WHERE id = $1 AND password_hash = $2 AND status = 'active' AND deleted_at IS NULL
     ON CONFLICT (user_id) DO UPDATE SET challenge_id = excluded.challenge_id, code_hash = excluded.code_hash,
       expires_at = excluded.expires_at, password_changed_at = excluded.password_changed_at, attempts = 0`,
    [userId, passwordHash, id, hash, minutes]
  );
  return result.rowCount === 1;
}

export async function claimCode(id: string, hash: string, maxAttempts: number) {
  return withTransaction(async client => {
    const claimed = await client.query<{user_id: string; matches: boolean}>(
      `UPDATE login_codes c SET attempts = attempts + 1 FROM users u
       WHERE c.challenge_id = $1 AND c.user_id = u.id AND c.expires_at > now() AND c.attempts < $3
         AND c.password_changed_at = u.password_changed_at AND u.status = 'active' AND u.deleted_at IS NULL
         AND (u.locked_until IS NULL OR u.locked_until <= now())
         AND (NOT u.must_change_password OR u.temp_password_expires_at > now())
       RETURNING c.user_id, c.code_hash = $2 AS matches`, [id, hash, maxAttempts]);
    const row = claimed.rows[0];
    if (!row?.matches) return null;
    await client.query('DELETE FROM login_codes WHERE challenge_id = $1', [id]);
    return row.user_id;
  });
}
