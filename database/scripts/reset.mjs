#!/usr/bin/env node
/**
 * Destroys and rebuilds the development database from zero.
 *
 * This is the reproducibility proof for the whole schema: if `db:reset` produces a
 * working database twice in a row, the migrations are complete and the seeds are
 * idempotent. Run it after pulling schema changes, or when the cluster is wedged.
 *
 * Usage: node database/scripts/reset.mjs [--force]
 */
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { loadDotEnv } from '../../scripts/lib/env.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
loadDotEnv(join(ROOT, '.env'));

const log = (message) => console.log(`[reset] ${message}`);
const force = process.argv.includes('--force');

function databaseUrl() {
  const { DATABASE_URL, PG_APP_USER, PG_APP_PASSWORD, PG_HOST, PG_PORT, PG_DATABASE } = process.env;
  if (PG_APP_PASSWORD) {
    return `postgresql://${encodeURIComponent(PG_APP_USER)}:${encodeURIComponent(PG_APP_PASSWORD)}@${PG_HOST ?? '127.0.0.1'}:${PG_PORT ?? '5432'}/${PG_DATABASE}`;
  }
  if (DATABASE_URL) return DATABASE_URL;
  throw new Error('No database configuration: set PG_APP_PASSWORD or DATABASE_URL in .env');
}

function run(script, ...args) {
  log(`running ${script} ${args.join(' ')}`.trim());
  // Args must be separate argv entries: passing "pg.mjs bootstrap" as one string
  // makes Node look for a file whose name contains a space.
  execFileSync(process.execPath, [join(ROOT, script), ...args], {
    stdio: 'inherit',
    cwd: ROOT,
    env: process.env,
  });
}

async function main() {
  if (process.env.NODE_ENV === 'production' && !force) {
    throw new Error('refusing to reset a production database (pass --force to override)');
  }

  const client = new pg.Client({ connectionString: databaseUrl(), application_name: 'ro-wise-reset' });
  await client.connect();
  try {
    log('dropping schema public (all objects, all data)');
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
    // The application role owns the database, so it owns the recreated schema.
    await client.query('GRANT ALL ON SCHEMA public TO CURRENT_USER');
  } finally {
    await client.end();
  }

  run('database/scripts/migrate.mjs');
  // Recreate extensions that live in schema public: dropping the schema CASCADE takes
  // them with it, and pgvector needs a superuser to come back.
  run('database/scripts/pg.mjs', 'bootstrap');
  run('database/scripts/seed.mjs');

  log('done — database rebuilt from zero');
}

main().catch((error) => {
  console.error(`[reset] FAILED: ${error.message}`);
  process.exitCode = 1;
});
