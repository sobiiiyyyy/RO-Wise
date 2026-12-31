#!/usr/bin/env node
/**
 * Applies reference data and the demo dataset.
 *
 * Two stages:
 *   1. every *.sql in database/seeds, in filename order (idempotent by UPSERT)
 *   2. the demo generator, which skips inserts when data already exists
 *
 * Usage: node database/scripts/seed.mjs [--password "YourPass1!"]
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { loadDotEnv } from '../../scripts/lib/env.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
loadDotEnv(join(ROOT, '.env'));

const SEEDS_DIR = join(ROOT, 'database', 'seeds');

const log = (message) => console.log(`[seed] ${message}`);

function databaseUrl() {
  const { DATABASE_URL, PG_APP_USER, PG_APP_PASSWORD, PG_HOST, PG_PORT, PG_DATABASE } = process.env;
  if (PG_APP_PASSWORD) {
    return `postgresql://${encodeURIComponent(PG_APP_USER)}:${encodeURIComponent(PG_APP_PASSWORD)}@${PG_HOST ?? '127.0.0.1'}:${PG_PORT ?? '5432'}/${PG_DATABASE}`;
  }
  if (DATABASE_URL) return DATABASE_URL;
  throw new Error('No database configuration: set PG_APP_PASSWORD or DATABASE_URL in .env');
}

async function main() {
  const passwordIndex = process.argv.indexOf('--password');
  const password = passwordIndex > -1 ? process.argv[passwordIndex + 1] : process.env.DEMO_PASSWORD;

  const client = new pg.Client({ connectionString: databaseUrl(), application_name: 'ro-wise-seed' });
  await client.connect();

  try {
    // Fail early and clearly if the schema is missing.
    const table = await client.query(
      "SELECT to_regclass('public.water_quality_parameters') AS exists"
    );
    if (!table.rows[0].exists) {
      throw new Error('schema not found — run: npm run db:migrate');
    }

    const files = (await readdir(SEEDS_DIR)).filter((file) => file.endsWith('.sql')).sort();
    for (const file of files) {
      const sql = await readFile(join(SEEDS_DIR, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('COMMIT');
        log(`applied ${file}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`${file} failed: ${error.message}`, { cause: error });
      }
    }

    const { seedDemo } = await import('../seeds/002_demo.mjs');
    await client.query('BEGIN');
    try {
      const result = await seedDemo(client, { password });
      await client.query('COMMIT');

      if (result.skippedUsers) {
        log('accounts already exist — reference data refreshed, demo data left alone (use db:reset to start over)');
      } else if (result.skippedReadings) {
        log('demo readings already present — reference data refreshed only');
      } else {
        log(
          `demo data: ${result.readingCount} readings, ${result.itemCount} measurements, ` +
            '2 plants, 5 users'
        );
      }
      if (!result.skippedUsers) log(`demo password: ${result.password} (change it before the demonstration)`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }

    const summary = await client.query(`
      SELECT
        (SELECT count(*) FROM users)::int            AS users,
        (SELECT count(*) FROM plants)::int           AS plants,
        (SELECT count(*) FROM plant_members)::int    AS members,
        (SELECT count(*) FROM water_quality_parameters)::int AS parameters,
        (SELECT count(*) FROM water_quality_readings)::int   AS readings,
        (SELECT count(*) FROM water_quality_items)::int      AS items
    `);
    log(`counts: ${JSON.stringify(summary.rows[0])}`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`[seed] FAILED: ${error.message}`);
  process.exitCode = 1;
});
