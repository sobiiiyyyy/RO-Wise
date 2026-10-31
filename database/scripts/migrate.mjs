#!/usr/bin/env node
/**
 * Migration runner.
 *
 * Rules it enforces:
 *   - migrations are applied in filename order, each inside its own transaction
 *   - an already-applied migration is never re-run
 *   - an already-applied migration whose file content changed is a hard error
 *     (checksum guard) — history is immutable, changes ship as new files
 *   - a single advisory lock prevents two processes migrating concurrently
 *
 * Usage:
 *   node database/scripts/migrate.mjs            apply pending migrations
 *   node database/scripts/migrate.mjs --dry-run  show what would run
 *   node database/scripts/migrate.mjs --status   show applied migrations
 */
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import pg from 'pg';
import { loadDotEnv } from '../../scripts/lib/env.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
loadDotEnv(join(ROOT, '.env'));

const MIGRATIONS_DIR = join(ROOT, 'database', 'migrations');
const LOCK_KEY = 918_273_645; // arbitrary, stable: identifies this project's migration lock

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const statusOnly = args.has('--status');

const log = (message) => console.log(`[migrate] ${message}`);

function databaseUrl() {
  // Explicit override wins: this is how the test suite points the runner at
  // ro_wise_test without touching the development database.
  if (process.env.RO_WISE_DATABASE_URL) return process.env.RO_WISE_DATABASE_URL;
  const { DATABASE_URL, PG_APP_USER, PG_APP_PASSWORD, PG_HOST, PG_PORT, PG_DATABASE } = process.env;
  if (PG_APP_PASSWORD) {
    return `postgresql://${encodeURIComponent(PG_APP_USER)}:${encodeURIComponent(PG_APP_PASSWORD)}@${PG_HOST ?? '127.0.0.1'}:${PG_PORT ?? '5432'}/${PG_DATABASE}`;
  }
  if (DATABASE_URL) return DATABASE_URL;
  throw new Error('No database configuration: set PG_APP_PASSWORD or DATABASE_URL in .env');
}

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

async function listMigrations() {
  const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith('.sql')).sort();
  return Promise.all(
    files.map(async (file) => {
      const sql = await readFile(join(MIGRATIONS_DIR, file), 'utf8');
      return { version: file.slice(0, 4), file, sql, checksum: sha256(sql) };
    })
  );
}

async function main() {
  const client = new pg.Client({ connectionString: databaseUrl(), application_name: 'ro-wise-migrate' });
  await client.connect();

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version      text PRIMARY KEY,
        name         text        NOT NULL,
        checksum     text        NOT NULL,
        applied_at   timestamptz NOT NULL DEFAULT now(),
        execution_ms integer     NOT NULL
      )
    `);

    const applied = new Map(
      (await client.query('SELECT version, name, checksum, applied_at FROM schema_migrations')).rows.map(
        (row) => [row.version, row]
      )
    );

    const migrations = await listMigrations();

    if (statusOnly) {
      for (const migration of migrations) {
        const record = applied.get(migration.version);
        const state = record ? `applied ${record.applied_at.toISOString()}` : 'PENDING';
        console.log(`  ${migration.file.padEnd(28)} ${state}`);
        if (record && record.checksum !== migration.checksum) {
          console.log('      WARNING: file changed after it was applied');
        }
      }
      return;
    }

    const pending = migrations.filter((migration) => !applied.has(migration.version));

    // Immutability guard runs before anything is applied.
    for (const migration of migrations) {
      const record = applied.get(migration.version);
      if (record && record.checksum !== migration.checksum) {
        throw new Error(
          `${migration.file} changed after it was applied.\n` +
            'Migrations are immutable: revert the edit and ship a new migration instead.'
        );
      }
    }

    if (pending.length === 0) {
      log(`up to date (${applied.size} applied)`);
      return;
    }

    log(`${pending.length} pending migration(s)`);
    if (dryRun) {
      for (const migration of pending) log(`  would apply ${migration.file}`);
      return;
    }

    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    try {
      // Re-read under the lock: another process may have applied some meanwhile.
      const appliedNow = new Set(
        (await client.query('SELECT version FROM schema_migrations')).rows.map((row) => row.version)
      );

      for (const migration of pending) {
        if (appliedNow.has(migration.version)) continue;

        const startedAt = Date.now();
        await client.query('BEGIN');
        try {
          await client.query(migration.sql);
          const elapsed = Date.now() - startedAt;
          await client.query(
            'INSERT INTO schema_migrations (version, name, checksum, execution_ms) VALUES ($1, $2, $3, $4)',
            [migration.version, migration.file, migration.checksum, elapsed]
          );
          await client.query('COMMIT');
          log(`applied ${migration.file} (${elapsed} ms)`);
        } catch (error) {
          await client.query('ROLLBACK');
          throw new Error(`${migration.file} failed: ${error.message}`, { cause: error });
        }
      }
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
    }

    log('done');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`[migrate] FAILED: ${error.message}`);
  process.exitCode = 1;
});
