import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadDotEnv } from '../src/config/dotenv.ts';

/**
 * Test bootstrap. Runs before any test module is imported, which matters: env.ts
 * reads and validates the environment at import time, so DATABASE_URL must already
 * point at the test database — and NODE_ENV must already be 'test' — by the time a
 * test file imports the app.
 *
 * Note what is NOT imported here: `src/config/env.ts`. Importing it would evaluate
 * and freeze the environment before these assignments run (ES module imports are
 * hoisted), silently leaving the suite in development mode. The connection string is
 * therefore assembled locally from the parsed .env values.
 */
loadDotEnv(fileURLToPath(new URL('../../.env', import.meta.url)));

process.env.NODE_ENV = 'test';

const { PG_APP_USER, PG_APP_PASSWORD, PG_HOST, PG_PORT, PG_TEST_DATABASE, PG_DATABASE } = process.env;

const testDatabase = PG_TEST_DATABASE ?? `${PG_DATABASE ?? 'ro_wise'}_test`;

if (!PG_APP_USER || !PG_APP_PASSWORD) {
  throw new Error('PG_APP_USER / PG_APP_PASSWORD missing from .env — run npm run setup');
}

if (testDatabase === PG_DATABASE) {
  throw new Error(
    `Refusing to run tests against the development database "${testDatabase}". ` +
      'Set PG_TEST_DATABASE in .env to a separate database.'
  );
}

const testUrl =
  `postgresql://${encodeURIComponent(PG_APP_USER)}:${encodeURIComponent(PG_APP_PASSWORD)}` +
  `@${PG_HOST ?? '127.0.0.1'}:${PG_PORT ?? '5432'}/${testDatabase}`;

/**
 * Both forms are set, deliberately:
 *  - RO_WISE_DATABASE_URL  → the standalone scripts (migrations) read this
 *  - PG_DATABASE           → env.ts assembles its URL from the PG_* parts, and those
 *                            take precedence over DATABASE_URL by design. Overriding
 *                            the *part* is what actually redirects the app, then.
 */
process.env.DATABASE_URL = testUrl;
process.env.RO_WISE_DATABASE_URL = testUrl;
process.env.PG_DATABASE = testDatabase;

// Bring the test schema up to date. Idempotent: applied migrations are skipped and
// the runner's checksum guard catches an edited migration file.
execFileSync(
  process.execPath,
  [fileURLToPath(new URL('../../database/scripts/migrate.mjs', import.meta.url))],
  { stdio: 'ignore', env: process.env }
);

/**
 * Reference data (the parameter master) is part of the schema's meaning, not test
 * furniture: readings are validated against it, so the test database needs it too.
 * The seed file is idempotent (ON CONFLICT DO UPDATE).
 */
const reference = new pg.Client({ connectionString: testUrl, application_name: 'ro-wise-test-setup' });
await reference.connect();
try {
  await reference.query(
    readFileSync(
      fileURLToPath(new URL('../../database/seeds/001_reference.sql', import.meta.url)),
      'utf8'
    )
  );
} finally {
  await reference.end();
}
