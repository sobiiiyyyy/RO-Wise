import { query } from '../config/database.ts';
import type { CreateRefreshTokenInput, RefreshTokenRow } from '../models/user.model.ts';

/**
 * Refresh-token data access. Only SHA-256 hashes are stored; the raw token never
 * reaches the database.
 */

export async function insertRefreshToken(input: CreateRefreshTokenInput): Promise<{ id: string }> {
  const result = await query<{ id: string }>(
    `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [input.userId, input.tokenHash, input.familyId, input.expiresAt, input.ip ?? null, input.userAgent ?? null]
  );
  const row = result.rows[0];
  if (!row) throw new Error('insertRefreshToken: no row returned');
  return row;
}

export async function findRefreshToken(tokenHash: string): Promise<RefreshTokenRow | null> {
  const result = await query<RefreshTokenRow>(
    `SELECT id, user_id, family_id, expires_at, revoked_at, replaced_by_token_id, created_at
       FROM refresh_tokens WHERE token_hash = $1`,
    [tokenHash]
  );
  return result.rows[0] ?? null;
}

export async function revokeRefreshToken(id: string, replacedByTokenId?: string): Promise<void> {
  await query(
    `UPDATE refresh_tokens
        SET revoked_at = COALESCE(revoked_at, now()),
            replaced_by_token_id = COALESCE($2, replaced_by_token_id)
      WHERE id = $1`,
    [id, replacedByTokenId ?? null]
  );
}

/** Revokes an entire rotation chain — the response to a detected token replay. */
export async function revokeTokenFamily(familyId: string): Promise<number> {
  const result = await query(
    'UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE family_id = $1 AND revoked_at IS NULL',
    [familyId]
  );
  return result.rowCount ?? 0;
}

/** Used by password changes: every existing session must end. */
export async function revokeAllUserTokens(userId: string): Promise<number> {
  const result = await query(
    'UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()) WHERE user_id = $1 AND revoked_at IS NULL',
    [userId]
  );
  return result.rowCount ?? 0;
}

/** When the login that started this rotation chain happened (absolute session age). */
export async function familyStartedAt(familyId: string): Promise<Date | null> {
  const result = await query<{ started: Date | null }>(
    'SELECT min(created_at) AS started FROM refresh_tokens WHERE family_id = $1',
    [familyId]
  );
  return result.rows[0]?.started ?? null;
}
