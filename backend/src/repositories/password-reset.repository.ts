import type pg from 'pg';
import { executor, query } from '../config/database.ts';

/** Password-recovery requests and password history. SQL only. */

type Executor = Pick<pg.PoolClient, 'query'> | pg.Pool;

export interface ResetRequestRow {
  id: string;
  user_id: string;
  code_hash: string;
  expires_at: Date;
  attempts: number;
  created_at: Date;
}

export async function countRecentRequests(userId: string, sinceMinutes: number): Promise<number> {
  const result = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM password_reset_requests
      WHERE user_id = $1 AND created_at > now() - ($2 || ' minutes')::interval`,
    [userId, String(sinceMinutes)]
  );
  return result.rows[0]?.count ?? 0;
}

export async function latestRequestAt(userId: string): Promise<Date | null> {
  const result = await query<{ created_at: Date }>(
    'SELECT created_at FROM password_reset_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
    [userId]
  );
  return result.rows[0]?.created_at ?? null;
}

/** Every unfinished request for the user stops working (a new code supersedes old ones). */
export async function invalidateOpenRequests(userId: string, client: Executor = executor()): Promise<void> {
  await client.query(
    `UPDATE password_reset_requests SET invalidated_at = now()
      WHERE user_id = $1 AND consumed_at IS NULL AND invalidated_at IS NULL`,
    [userId]
  );
}

export async function createRequest(input: {
  userId: string;
  codeHash: string;
  expiresAt: Date;
  ip: string | null;
  userAgent: string | null;
}): Promise<{ id: string }> {
  const result = await query<{ id: string }>(
    `INSERT INTO password_reset_requests (user_id, code_hash, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [input.userId, input.codeHash, input.expiresAt, input.ip, input.userAgent]
  );
  const row = result.rows[0];
  if (!row) throw new Error('createRequest: no row returned');
  return row;
}

/** The single live, unverified code for a user, if any. */
export async function findLiveRequest(userId: string): Promise<ResetRequestRow | null> {
  const result = await query<ResetRequestRow>(
    `SELECT id, user_id, code_hash, expires_at, attempts, created_at
       FROM password_reset_requests
      WHERE user_id = $1 AND verified_at IS NULL AND consumed_at IS NULL
        AND invalidated_at IS NULL AND expires_at > now()
      ORDER BY created_at DESC LIMIT 1`,
    [userId]
  );
  return result.rows[0] ?? null;
}

/** Atomically counts a wrong guess; returns the new attempt count. */
export async function recordFailedAttempt(requestId: string): Promise<number> {
  const result = await query<{ attempts: number }>(
    'UPDATE password_reset_requests SET attempts = attempts + 1 WHERE id = $1 RETURNING attempts',
    [requestId]
  );
  return result.rows[0]?.attempts ?? 0;
}

export async function invalidateRequest(requestId: string): Promise<void> {
  await query('UPDATE password_reset_requests SET invalidated_at = now() WHERE id = $1', [requestId]);
}

export async function markVerified(requestId: string, resetTokenHash: string, resetExpiresAt: Date): Promise<void> {
  await query(
    `UPDATE password_reset_requests
        SET verified_at = now(), reset_token_hash = $2, reset_expires_at = $3
      WHERE id = $1`,
    [requestId, resetTokenHash, resetExpiresAt]
  );
}

/** Claims a verified request by its reset token — single use, enforced in one statement. */
export async function consumeByResetToken(
  resetTokenHash: string,
  client: Executor
): Promise<{ id: string; user_id: string } | null> {
  const result = await client.query<{ id: string; user_id: string }>(
    `UPDATE password_reset_requests
        SET consumed_at = now()
      WHERE reset_token_hash = $1 AND verified_at IS NOT NULL AND consumed_at IS NULL
        AND invalidated_at IS NULL AND reset_expires_at > now()
      RETURNING id, user_id`,
    [resetTokenHash]
  );
  return result.rows[0] ?? null;
}

/* ── password history ─────────────────────────────────────────────────────── */

export async function recentPasswordHashes(userId: string, depth: number): Promise<string[]> {
  if (depth <= 0) return [];
  const result = await query<{ password_hash: string }>(
    'SELECT password_hash FROM password_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
    [userId, depth]
  );
  return result.rows.map((row) => row.password_hash);
}

export async function rememberPassword(userId: string, passwordHash: string, depth: number, client: Executor = executor()): Promise<void> {
  await client.query('INSERT INTO password_history (user_id, password_hash) VALUES ($1, $2)', [userId, passwordHash]);
  // Keep only what the policy needs; old hashes are liability, not value.
  await client.query(
    `DELETE FROM password_history
      WHERE user_id = $1 AND id NOT IN (
        SELECT id FROM password_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2
      )`,
    [userId, Math.max(depth, 1)]
  );
}
