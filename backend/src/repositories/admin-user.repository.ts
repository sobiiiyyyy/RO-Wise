import type { PaginationMeta, PlantMembershipSummary, PlantRole, UpdateUserInput, UserListQuery } from '@ro-wise/shared';
import { buildPaginationMeta, toOffset } from '@ro-wise/shared';
import type pg from 'pg';
import { executor, query } from '../config/database.ts';
import { USER_UPDATABLE_COLUMNS, type ManagedUserRow } from '../models/user.model.ts';

/** Account administration queries (super admin). SQL only. */

type Executor = Pick<pg.PoolClient, 'query'> | pg.Pool;

const COLUMNS = `
  id, email, full_name, global_role, status, must_change_password,
  temp_password_expires_at, last_login_at, created_at
`;

export async function listUsers(options: UserListQuery): Promise<{ rows: ManagedUserRow[]; meta: PaginationMeta }> {
  const params: unknown[] = [];
  const conditions = ['deleted_at IS NULL'];
  if (options.search) {
    params.push(`%${options.search}%`);
    conditions.push(`(full_name ILIKE $${params.length} OR email::text ILIKE $${params.length})`);
  }
  if (options.status) {
    params.push(options.status);
    conditions.push(`status = $${params.length}`);
  }
  if (options.globalRole) {
    params.push(options.globalRole);
    conditions.push(`global_role = $${params.length}`);
  }
  const where = `WHERE ${conditions.join(' AND ')}`;

  const total = await query<{ count: number }>(`SELECT count(*)::int AS count FROM users ${where}`, params);
  const paged = [...params, options.pageSize, toOffset(options)];
  const rows = await query<ManagedUserRow>(
    `SELECT ${COLUMNS} FROM users ${where}
      ORDER BY (global_role = 'super_admin') DESC, full_name
      LIMIT $${paged.length - 1} OFFSET $${paged.length}`,
    paged
  );
  return { rows: rows.rows, meta: buildPaginationMeta(options, total.rows[0]?.count ?? 0) };
}

export async function findUser(id: string, client: Executor = executor()): Promise<ManagedUserRow | null> {
  const result = await client.query<ManagedUserRow>(
    `SELECT ${COLUMNS} FROM users WHERE id = $1 AND deleted_at IS NULL`,
    [id]
  );
  return result.rows[0] ?? null;
}

export async function emailExists(email: string): Promise<boolean> {
  const result = await query('SELECT 1 FROM users WHERE email = $1', [email]);
  return (result.rowCount ?? 0) > 0;
}

/** Memberships for many users in one query, keyed by user id. */
export async function membershipsFor(userIds: string[]): Promise<Map<string, PlantMembershipSummary[]>> {
  const map = new Map<string, PlantMembershipSummary[]>();
  if (userIds.length === 0) return map;
  const result = await query<{ user_id: string; plant_id: string; code: string; name: string; role: PlantRole }>(
    `SELECT pm.user_id, pm.plant_id, p.code, p.name, pm.role
       FROM plant_members pm JOIN plants p ON p.id = pm.plant_id
      WHERE pm.user_id = ANY($1::uuid[]) AND p.deleted_at IS NULL
      ORDER BY p.name`,
    [userIds]
  );
  for (const row of result.rows) {
    const list = map.get(row.user_id) ?? [];
    list.push({ plantId: row.plant_id, code: row.code, name: row.name, role: row.role });
    map.set(row.user_id, list);
  }
  return map;
}

export async function insertUser(
  client: Executor,
  input: {
    email: string;
    fullName: string;
    globalRole: string;
    passwordHash: string;
    tempPasswordExpiresAt: Date;
    createdBy: string;
  }
): Promise<{ id: string }> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO users
       (email, password_hash, full_name, global_role, must_change_password, temp_password_expires_at, created_by)
     VALUES ($1, $2, $3, $4, true, $5, $6)
     RETURNING id`,
    [input.email, input.passwordHash, input.fullName, input.globalRole, input.tempPasswordExpiresAt, input.createdBy]
  );
  const row = result.rows[0];
  if (!row) throw new Error('insertUser: no row returned');
  return row;
}

export async function assignPlants(
  client: Executor,
  userId: string,
  assignments: readonly { plantId: string; role: PlantRole }[]
): Promise<void> {
  if (assignments.length === 0) return;
  await client.query(
    `INSERT INTO plant_members (user_id, plant_id, role)
     SELECT $1, * FROM unnest($2::uuid[], $3::text[])`,
    [userId, assignments.map((entry) => entry.plantId), assignments.map((entry) => entry.role)]
  );
}

export async function existingPlantIds(plantIds: string[]): Promise<Set<string>> {
  if (plantIds.length === 0) return new Set();
  const result = await query<{ id: string }>(
    'SELECT id FROM plants WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL',
    [plantIds]
  );
  return new Set(result.rows.map((row) => row.id));
}

export async function updateUser(id: string, input: UpdateUserInput): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [id];
  for (const [key, column] of Object.entries(USER_UPDATABLE_COLUMNS)) {
    if (!(key in input)) continue;
    params.push((input as Record<string, unknown>)[key]);
    sets.push(`${column} = $${params.length}`);
  }
  if (sets.length === 0) return;
  await query(`UPDATE users SET ${sets.join(', ')} WHERE id = $1`, params);
}

export async function setTemporaryPassword(id: string, passwordHash: string, expiresAt: Date): Promise<void> {
  await query(
    `UPDATE users
        SET password_hash = $2, password_changed_at = now(), must_change_password = true,
            temp_password_expires_at = $3, failed_attempts = 0, locked_until = NULL
      WHERE id = $1`,
    [id, passwordHash, expiresAt]
  );
}

export async function countActiveSuperAdmins(): Promise<number> {
  const result = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM users
      WHERE global_role = 'super_admin' AND status = 'active' AND deleted_at IS NULL`
  );
  return result.rows[0]?.count ?? 0;
}
