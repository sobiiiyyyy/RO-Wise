import { fileURLToPath } from 'node:url';
import { loadDotEnv } from '../src/config/dotenv.ts';
import { buildDatabaseUrl } from '../src/config/env.ts';

/**
 * Loads the repository-level .env so integration tests exercise the same
 * configuration as the running application, then points the suite at the
 * dedicated test database.
 *
 * Override semantics matter here: a stale DATABASE_URL left in the shell must
 * never be able to send a test run at the development database.
 */
loadDotEnv(fileURLToPath(new URL('../../.env', import.meta.url)));

process.env.NODE_ENV = 'test';

const { PG_APP_USER, PG_APP_PASSWORD, PG_HOST, PG_PORT, PG_TEST_DATABASE } = process.env;

if (PG_APP_USER && PG_APP_PASSWORD && PG_TEST_DATABASE) {
  process.env.DATABASE_URL = buildDatabaseUrl({
    user: PG_APP_USER,
    password: PG_APP_PASSWORD,
    host: PG_HOST ?? '127.0.0.1',
    port: PG_PORT ?? '5432',
    database: PG_TEST_DATABASE,
  });
}
