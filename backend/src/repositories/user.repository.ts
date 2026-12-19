import type { PlantMembershipSummary, PlantRole } from '@ro-wise/shared';
import { query } from '../config/database.ts';
import type { CreateUserInput, UserRow } from '../models/user.model.ts';

/**
 * User data access — accounts, login counters and plant memberships.
 *
 * SQL only — no business rules. Every statement is parameterised; there is no
 * string interpolation of user input anywhere in this file.
 */

const USER_COLUMNS = `
  id, email, password_hash, full_name, global_role, status,
  failed_attempts, locked_until, last_login_at, must_change_password, temp_password_expires_at, password_changed_at
`;

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const result = await query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE email = $1 AND deleted_at IS NULL`,
    [email]
  );
  return result.rows[0] ?? null;
}

export async function findUserById(id: string): Promise<UserRow | null> {
  const result = await query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE id = $1 AND deleted_at IS NULL`,
    [id]
  );
  return result.rows[0] ?? null;
}

export async function countUsers(): Promise<number> {
  const result = await query<{ count: number }>('SELECT count(*)::int AS count FROM users');
  return result.rows[0]?.count ?? 0;
}

export async function createUser(input: CreateUserInput): Promise<{ id: string }> {
  const result = await query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, global_role)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [input.email, input.passwordHash, input.fullName, input.globalRole]
  );
  const row = result.rows[0];
  if (!row) throw new Error('createUser: no row returned');
  return row;
}

export async function recordLoginSuccess(userId: string): Promise<void> {
  await query(
    `UPDATE users
        SET last_login_at = now(), failed_attempts = 0, locked_until = NULL
      WHERE id = $1`,
    [userId]
  );
}

/**
 * Increments the failure counter and locks the account once the threshold is hit.
 * Done in one statement so two concurrent bad logins cannot both read the old count.
 */
export async function recordLoginFailure(
  userId: string,
  maxAttempts: number,
  lockMinutes: number
): Promise<{ failedAttempts: number; lockedUntil: Date | null }> {
  const result = await query<{ failed_attempts: number; locked_until: Date | null }>(
    `UPDATE users
        SET failed_attempts = failed_attempts + 1,
            locked_until = CASE
              WHEN failed_attempts + 1 >= $2 THEN now() + ($3 || ' minutes')::interval
              ELSE locked_until
            END
      WHERE id = $1
      RETURNING failed_attempts, locked_until`,
    [userId, maxAttempts, String(lockMinutes)]
  );
  const row = result.rows[0];
  return { failedAttempts: row?.failed_attempts ?? 0, lockedUntil: row?.locked_until ?? null };
}

export async function clearLoginLock(userId: string): Promise<void> {
  await query('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1', [userId]);
}

export async function updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
  await query(
    `UPDATE users
        SET password_hash = $2, password_changed_at = now(),
            must_change_password = false, temp_password_expires_at = NULL
      WHERE id = $1`,
    [userId, passwordHash]
  );
}

/* ── membership ───────────────────────────────────────────────────────────── */

export async function findMemberships(userId: string): Promise<PlantMembershipSummary[]> {
  const result = await query<{ plant_id: string; code: string; name: string; role: PlantRole }>(
    `SELECT pm.plant_id, p.code, p.name, pm.role
       FROM plant_members pm
       JOIN plants p ON p.id = pm.plant_id
      WHERE pm.user_id = $1 AND p.deleted_at IS NULL
      ORDER BY p.name`,
    [userId]
  );
  return result.rows.map((row) => ({
    plantId: row.plant_id,
    code: row.code,
    name: row.name,
    role: row.role,
  }));
}
