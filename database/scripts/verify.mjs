#!/usr/bin/env node
/**
 * Schema verification — the "test" half of the Phase 1 build step.
 *
 * Two kinds of check:
 *   1. structural  — tables, indexes, constraints and types exist as designed
 *   2. behavioural — the constraints actually reject bad data and triggers fire
 *
 * Behavioural checks run inside a transaction that is always rolled back, so the
 * verifier is safe to run against a populated development database.
 *
 * Usage: node database/scripts/verify.mjs
 */
import { join, resolve } from 'node:path';
import pg from 'pg';
import { loadDotEnv } from '../../scripts/lib/env.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
loadDotEnv(join(ROOT, '.env'));

function databaseUrl() {
  const { DATABASE_URL, PG_APP_USER, PG_APP_PASSWORD, PG_HOST, PG_PORT, PG_DATABASE } = process.env;
  if (PG_APP_PASSWORD) {
    return `postgresql://${encodeURIComponent(PG_APP_USER)}:${encodeURIComponent(PG_APP_PASSWORD)}@${PG_HOST ?? '127.0.0.1'}:${PG_PORT ?? '5432'}/${PG_DATABASE}`;
  }
  if (DATABASE_URL) return DATABASE_URL;
  throw new Error('No database configuration: set PG_APP_PASSWORD or DATABASE_URL in .env');
}

const results = [];
const pass = (name, detail = '') => results.push({ name, ok: true, detail });
const fail = (name, detail = '') => results.push({ name, ok: false, detail });

const EXPECTED_TABLES = [
  'app_settings',
  'audit_logs',
  'chemicals',
  'inventory_transactions',
  'plant_chemicals',
  'plant_members',
  'plants',
  'refresh_tokens',
  'schema_migrations',
  'users',
  'water_quality_items',
  'water_quality_parameters',
  'water_quality_readings',
];

/** Runs a query that must succeed. */
async function expectOk(client, name, sql, params = []) {
  try {
    await client.query(sql, params);
    pass(name);
  } catch (error) {
    fail(name, error.message);
  }
}

/** Runs a query that must fail with a specific SQLSTATE (23xxx = integrity error). */
async function expectFails(client, name, sql, params, expectedCode) {
  await client.query('SAVEPOINT expect');
  try {
    await client.query(sql, params);
    await client.query('RELEASE SAVEPOINT expect');
    fail(name, 'statement succeeded but should have been rejected');
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT expect');
    if (error.code === expectedCode) pass(name, `rejected with ${error.code}`);
    else fail(name, `expected SQLSTATE ${expectedCode}, got ${error.code}: ${error.message}`);
  }
}

async function main() {
  const client = new pg.Client({ connectionString: databaseUrl(), application_name: 'ro-wise-verify' });
  await client.connect();

  try {
    // ── structural ─────────────────────────────────────────────────────────
    const tables = (
      await client.query(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
      )
    ).rows.map((row) => row.table_name);

    for (const table of EXPECTED_TABLES) {
      if (tables.includes(table)) pass(`table ${table}`);
      else fail(`table ${table}`, 'missing');
    }

    const extensions = (await client.query('SELECT extname FROM pg_extension')).rows.map((r) => r.extname);
    extensions.includes('citext') ? pass('extension citext') : fail('extension citext', 'missing');

    const indexes = (await client.query("SELECT indexname FROM pg_indexes WHERE schemaname = 'public'")).rows.map(
      (r) => r.indexname
    );
    for (const index of [
      'water_quality_readings_unique_idx',
      'water_quality_readings_history_idx',
      'refresh_tokens_family_idx',
      'plant_members_unique',
      'inventory_transactions_stock_idx',
    ]) {
      indexes.includes(index) ? pass(`index ${index}`) : fail(`index ${index}`, 'missing');
    }

    // Engineering values must be exact decimals, not binary floats.
    const numericColumns = (
      await client.query(
        `SELECT table_name, column_name, data_type FROM information_schema.columns
         WHERE table_schema = 'public' AND column_name IN ('value', 'design_recovery_pct', 'design_capacity_m3h')`
      )
    ).rows.filter((row) => row.data_type === 'numeric');
    numericColumns.length === 3
      ? pass('numeric types for measured values')
      : fail('numeric types for measured values', `only ${numericColumns.length}/3 columns are numeric`);

    // ── behavioural (always rolled back) ───────────────────────────────────
    await client.query('BEGIN');

    const plantId = (await client.query('SELECT id FROM plants LIMIT 1')).rows[0]?.id;
    const userId = (await client.query('SELECT id FROM users LIMIT 1')).rows[0]?.id;
    const parameterId = (await client.query('SELECT id FROM water_quality_parameters LIMIT 1')).rows[0]?.id;

    if (!plantId || !userId || !parameterId) {
      fail('behavioural checks', 'no seed data — run npm run db:seed first');
    } else {
      const chemicalId = (await client.query('SELECT id FROM chemicals LIMIT 1')).rows[0]?.id;
      if (chemicalId) {
        await expectFails(
          client,
          'rejects chemical strength above 100 %',
          `UPDATE chemicals SET product_strength_pct = 150 WHERE id = $1`,
          [chemicalId],
          '23514'
        );
        await client.query('SAVEPOINT inv');
        await client.query(
          `INSERT INTO plant_chemicals (plant_id, chemical_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [plantId, chemicalId]
        );
        await expectFails(
          client,
          'rejects a consumption with a positive quantity',
          `INSERT INTO inventory_transactions (plant_id, chemical_id, type, quantity, recorded_by)
           VALUES ($1, $2, 'consumption', 5, $3)`,
          [plantId, chemicalId, userId],
          '23514'
        );
        await client.query('ROLLBACK TO SAVEPOINT inv');
      }

      await expectFails(
        client,
        'rejects invalid sample_point',
        `INSERT INTO water_quality_readings (plant_id, sample_point, sampled_at, recorded_by)
         VALUES ($1, 'not_a_real_point', now(), $2)`,
        [plantId, userId],
        '23514'
      );

      await expectFails(
        client,
        'rejects void without reason',
        `INSERT INTO water_quality_readings (plant_id, sample_point, sampled_at, recorded_by, status)
         VALUES ($1, 'permeate', now() - interval '100 days', $2, 'void')`,
        [plantId, userId],
        '23514'
      );

      await expectFails(
        client,
        'rejects duplicate reading',
        `INSERT INTO water_quality_readings (plant_id, sample_point, sampled_at, recorded_by)
         SELECT plant_id, sample_point, sampled_at, recorded_by
         FROM water_quality_readings WHERE status <> 'void' LIMIT 1`,
        [],
        '23505'
      );

      await expectFails(
        client,
        'rejects orphaned membership',
        `INSERT INTO plant_members (plant_id, user_id, role)
         VALUES ($1, gen_random_uuid(), 'operator')`,
        [plantId],
        '23503'
      );

      // updated_at must be maintained by the trigger, not by the caller.
      const before = (
        await client.query('SELECT updated_at FROM plants WHERE id = $1', [plantId])
      ).rows[0].updated_at;
      await client.query("UPDATE plants SET notes = 'trigger check' WHERE id = $1", [plantId]);
      const after = (
        await client.query('SELECT updated_at FROM plants WHERE id = $1', [plantId])
      ).rows[0].updated_at;
      after > before ? pass('updated_at trigger fires') : fail('updated_at trigger fires', 'timestamp unchanged');

      // ON DELETE CASCADE: removing a reading must not orphan its measurements.
      const readingId = (
        await client.query('SELECT id FROM water_quality_readings LIMIT 1')
      ).rows[0].id;
      await client.query(
        `INSERT INTO water_quality_items (reading_id, parameter_id, value, unit)
         VALUES ($1, $2, 1.5, 'mg/L') ON CONFLICT DO NOTHING`,
        [readingId, parameterId]
      );
      await client.query('DELETE FROM water_quality_readings WHERE id = $1', [readingId]);
      const orphans = await client.query(
        'SELECT count(*)::int AS count FROM water_quality_items WHERE reading_id = $1',
        [readingId]
      );
      orphans.rows[0].count === 0
        ? pass('cascade delete removes measurements')
        : fail('cascade delete removes measurements', `${orphans.rows[0].count} orphans remain`);
    }

    await client.query('ROLLBACK');
  } finally {
    await client.end();
  }

  // ── report ───────────────────────────────────────────────────────────────
  const width = Math.max(...results.map((r) => r.name.length)) + 2;
  console.log(`\n  Schema verification — ${results.length} checks\n  ${'-'.repeat(width + 12)}`);
  for (const result of results) {
    const mark = result.ok ? 'PASS' : 'FAIL';
    const colour = result.ok ? '\u001b[32m' : '\u001b[31m';
    console.log(`  ${result.name.padEnd(width)} ${colour}${mark}\u001b[0m ${result.detail}`);
  }

  const failures = results.filter((r) => !r.ok);
  console.log(`  ${'-'.repeat(width + 12)}`);
  console.log(`  ${results.length - failures.length}/${results.length} passed\n`);

  if (failures.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`[verify] FAILED: ${error.message}`);
  process.exitCode = 1;
});
