import { pool } from '../../src/config/database.ts';

/**
 * Test database helpers.
 *
 * Tests share one PostgreSQL instance (Vitest runs files sequentially), so each
 * file starts from a known-empty operational state. Reference data — parameters and
 * settings — is preserved: it is part of the schema's meaning, not test furniture.
 */
export { pool };

const OPERATIONAL_TABLES = [
  'audit_logs',
  'password_reset_requests',
  'email_change_requests',
  'password_history',
  'inventory_transactions',
  'plant_chemicals',
  'chemicals',
  'water_quality_items',
  'water_quality_readings',
  'plant_members',
  'plants',
  'refresh_tokens',
  'users',
].join(', ');

export async function resetOperationalData(): Promise<void> {
  await assertTestDatabase();
  await pool.query(`TRUNCATE ${OPERATIONAL_TABLES} RESTART IDENTITY CASCADE`);
}

/**
 * Last line of defence. Tests truncate tables; if the connection ever points at the
 * development database (a misconfiguration, not a hypothetical one) this stops the
 * run before any data is destroyed.
 */
async function assertTestDatabase(): Promise<void> {
  const result = await pool.query<{ name: string }>('SELECT current_database() AS name');
  const name = result.rows[0]?.name ?? '';
  if (!name.endsWith('_test')) {
    throw new Error(
      `Refusing to truncate "${name}": the test suite must run against a database whose ` +
        'name ends in "_test". Check PG_TEST_DATABASE in .env.'
    );
  }
}

export interface CreatedUser {
  id: string;
  email: string;
  password: string;
}

/** Inserts a user directly, bypassing the API — fixtures should not depend on the code under test. */
export async function createTestUser(options: {
  email: string;
  passwordHash: string;
  password?: string;
  fullName?: string;
  role?: 'super_admin' | 'user';
  status?: 'active' | 'inactive';
}): Promise<CreatedUser> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash, full_name, global_role, status)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [
      options.email,
      options.passwordHash,
      options.fullName ?? 'Test User',
      options.role ?? 'user',
      options.status ?? 'active',
    ]
  );

  const row = result.rows[0];
  if (!row) throw new Error('createTestUser: insert returned no row');

  return { id: row.id, email: options.email, password: options.password ?? '' };
}

export async function createTestPlant(code: string, name: string): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO plants (code, name, feed_source) VALUES ($1, $2, 'groundwater') RETURNING id`,
    [code, name]
  );
  const row = result.rows[0];
  if (!row) throw new Error('createTestPlant: insert returned no row');
  return row.id;
}

export async function addMembership(
  plantId: string,
  userId: string,
  role: 'plant_manager' | 'engineer' | 'operator' | 'viewer'
): Promise<void> {
  await pool.query(
    `INSERT INTO plant_members (plant_id, user_id, role) VALUES ($1, $2, $3)`,
    [plantId, userId, role]
  );
}
