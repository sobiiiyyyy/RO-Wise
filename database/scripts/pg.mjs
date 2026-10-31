#!/usr/bin/env node
/**
 * Local PostgreSQL lifecycle manager for RO-Wise.
 *
 * Runs the official PostgreSQL binaries (EDB distribution, extracted to .tools/pg/pgsql)
 * as a plain user process — no Windows service, no administrator rights, no Docker.
 *
 * Commands:
 *   init       create the cluster (initdb) + application roles/databases, then start it
 *   up         start the cluster (pg_ctl, falling back to a detached postgres.exe)
 *   run        run postgres.exe in the foreground (used when a managed service is unwanted)
 *   down       stop the cluster
 *   status     exit 0 when running, 1 when stopped
 *   ensure     init on first use, start when stopped
 *   bootstrap  (re)create the application role and databases
 *   console    interactive psql as the application role
 *   log        print the server log path
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { loadDotEnv } from '../../scripts/lib/env.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..');
loadDotEnv(join(ROOT, '.env'));

const PG_HOME = join(ROOT, '.tools', 'pg', 'pgsql');
const BIN = join(PG_HOME, 'bin');
const PGDATA = join(ROOT, 'database', '.pgdata');
const LOG_FILE = join(ROOT, '.tools', 'pg', 'postgres.log');
const PW_FILE = join(ROOT, '.tools', 'pg', '.initdb-password');
const BOOTSTRAP_SQL = join(ROOT, '.tools', 'pg', 'bootstrap.sql');

const HOST = process.env.PG_HOST ?? 'localhost';
const PORT = process.env.PG_PORT ?? '5432';
const SUPERUSER = process.env.PG_SUPERUSER ?? 'postgres';
const SUPER_PASSWORD = process.env.PG_SUPERPASSWORD ?? '';
const APP_USER = process.env.PG_APP_USER ?? 'ro_wise_app';
const APP_PASSWORD = process.env.PG_APP_PASSWORD ?? '';
const APP_DB = process.env.PG_DATABASE ?? 'ro_wise';
const TEST_DB = process.env.PG_TEST_DATABASE ?? 'ro_wise_test';

const log = (msg) => console.log(`[db] ${msg}`);

function fail(message) {
  console.error(`[db] ${message}`);
  process.exit(1);
}

function bin(name) {
  const file = join(BIN, `${name}.exe`);
  if (!existsSync(file)) {
    fail(
      `PostgreSQL binaries not found at ${BIN}\n` +
        '       Run: node scripts/fetch-postgres.mjs && tar -xf .tools/pg/*.zip -C .tools/pg'
    );
  }
  return file;
}

/** Child processes inherit stdio: that is the only pipe mode some sandboxes permit. */
function run(command, args, extraEnv = {}) {
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    env: { ...process.env, PGPASSWORD: SUPER_PASSWORD, PGCONNECT_TIMEOUT: '5', ...extraEnv },
  });
  if (result.error) fail(`${command}: ${result.error.message}`);
  return result.status ?? 1;
}

/** Quiet probe: exit code only, no console noise. */
function runQuiet(command, args, extraEnv = {}) {
  const result = spawnSync(command, args, {
    stdio: 'ignore',
    env: { ...process.env, PGPASSWORD: SUPER_PASSWORD, PGCONNECT_TIMEOUT: '5', ...extraEnv },
  });
  return result.status ?? 1;
}

const isInitialised = () => existsSync(join(PGDATA, 'PG_VERSION'));
const isRunning = () => runQuiet(bin('pg_isready'), ['-h', '127.0.0.1', '-p', PORT]) === 0;

const serverArgs = ['-D', PGDATA, '-p', PORT, '-c', 'listen_addresses=127.0.0.1'];

/* ── commands ─────────────────────────────────────────────────────────────── */

async function init() {
  if (!SUPER_PASSWORD || !APP_PASSWORD) {
    fail('PG_SUPERPASSWORD / PG_APP_PASSWORD missing — run `npm run setup` first');
  }
  if (isInitialised()) {
    log('cluster already initialised');
    await bootstrap();
    return await up();
  }

  log('initialising cluster (initdb)…');
  await mkdir(PGDATA, { recursive: true });
  await mkdir(join(ROOT, '.tools', 'pg'), { recursive: true });
  await writeFile(PW_FILE, `${SUPER_PASSWORD}\n`, 'utf8');

  try {
    const status = run(bin('initdb'), [
      '-D',
      PGDATA,
      '-U',
      SUPERUSER,
      `--pwfile=${PW_FILE}`,
      '--encoding=UTF8',
      '--locale=C',
      '--auth-local=scram-sha-256',
      '--auth-host=scram-sha-256',
    ]);
    if (status !== 0) fail('initdb failed');
  } finally {
    await rm(PW_FILE, { force: true });
  }

  await up();
  await bootstrap();
}

async function up() {
  if (!isInitialised()) fail('cluster not initialised — run `npm run db:init`');
  if (isRunning()) {
    log(`already running on ${HOST}:${PORT}`);
    return;
  }

  log(`starting PostgreSQL on ${HOST}:${PORT}…`);

  // Preferred: pg_ctl supervises the postmaster and waits for readiness.
  const viaCtl = runQuiet(bin('pg_ctl'), ['start', '-D', PGDATA, '-l', LOG_FILE, '-w', '-t', '60', '-o', serverArgs.join(' ')]);

  if (viaCtl === 0 || isRunning()) {
    log(`running on ${HOST}:${PORT} (log: ${LOG_FILE})`);
    return;
  }

  // Fallback: pg_ctl refused (restricted-token environments); launch postgres directly.
  log('pg_ctl unavailable here — launching postgres.exe directly');
  const child = spawn(bin('postgres'), serverArgs, {
    detached: true,
    stdio: 'ignore',
    env: process.env,
  });
  child.unref();

  for (let attempt = 0; attempt < 40; attempt += 1) {
    await new Promise((r) => setTimeout(r, 250));
    if (isRunning()) {
      log(`running on ${HOST}:${PORT} (pid ${child.pid})`);
      return;
    }
  }
  fail(`server did not become ready — see ${LOG_FILE}`);
}

/** Foreground server: keeps the process attached to the current terminal/session. */
function runForeground() {
  if (!isInitialised()) fail('cluster not initialised — run `npm run db:init`');
  log(`running PostgreSQL in the foreground on ${HOST}:${PORT} (Ctrl+C to stop)`);
  const child = spawn(bin('postgres'), serverArgs, { stdio: 'inherit', env: process.env });
  child.on('exit', (code) => process.exit(code ?? 0));
}

function down() {
  if (!isRunning()) {
    log('not running');
    return;
  }
  log('stopping…');
  if (runQuiet(bin('pg_ctl'), ['stop', '-D', PGDATA, '-m', 'fast', '-w']) !== 0) {
    // pg_ctl blocked: ask the postmaster to shut down via SQL.
    run(bin('psql'), ['-h', HOST, '-p', PORT, '-U', SUPERUSER, '-d', 'postgres', '-c', 'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid <> pg_backend_pid()'], {
      PGPASSWORD: SUPER_PASSWORD,
    });
    log('terminated client backends; stop the server process manually if still running');
    return;
  }
  log('stopped');
}

function status() {
  if (isRunning()) {
    log(`running on ${HOST}:${PORT}`);
    return 0;
  }
  log('not running');
  return 1;
}

async function bootstrap() {
  if (!APP_PASSWORD) fail('PG_APP_PASSWORD missing — run `npm run setup` first');
  if (!isRunning()) fail('server is not running');

  log('creating application role and databases…');
  const sql = `
\\set ON_ERROR_STOP on

-- Cluster-level least privilege: the application role may log in and own its
-- databases — it is not a superuser and cannot create roles or databases.
SELECT format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD %L',
              '${APP_USER}', :'app_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_USER}')\\gexec

SELECT format('ALTER ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L',
              '${APP_USER}', :'app_password')\\gexec

SELECT format('CREATE DATABASE %I OWNER %I', '${APP_DB}', '${APP_USER}')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = '${APP_DB}')\\gexec

SELECT format('CREATE DATABASE %I OWNER %I', '${TEST_DB}', '${APP_USER}')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = '${TEST_DB}')\\gexec

REVOKE ALL ON DATABASE ${APP_DB} FROM PUBLIC;
REVOKE ALL ON DATABASE ${TEST_DB} FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE ${APP_DB} TO ${APP_USER};
GRANT CONNECT, TEMPORARY ON DATABASE ${TEST_DB} TO ${APP_USER};

-- pgvector is not a trusted extension, so only a superuser may create it. Doing it
-- here means db:reset (which drops schema public CASCADE and takes extensions with
-- it) can restore it by re-running this bootstrap. Failure is non-fatal: FYP-I does
-- not use embeddings, and a machine without the binaries should still work.
\\connect ${APP_DB}
DO $$ BEGIN
  CREATE EXTENSION IF NOT EXISTS vector;
  RAISE NOTICE 'pgvector ready in ${APP_DB}';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pgvector unavailable in ${APP_DB} - skipping';
END $$;

\\connect ${TEST_DB}
DO $$ BEGIN
  CREATE EXTENSION IF NOT EXISTS vector;
  RAISE NOTICE 'pgvector ready in ${TEST_DB}';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pgvector unavailable in ${TEST_DB} - skipping';
END $$;
`;
  await writeFile(BOOTSTRAP_SQL, sql, 'utf8');

  const code = run(bin('psql'), [
    '-h',
    HOST,
    '-p',
    PORT,
    '-U',
    SUPERUSER,
    '-d',
    'postgres',
    '-v',
    'ON_ERROR_STOP=1',
    '-v',
    `app_password=${APP_PASSWORD}`,
    '-f',
    BOOTSTRAP_SQL,
  ]);
  if (code !== 0) fail('bootstrap SQL failed');
  log(`roles/databases ready: ${APP_DB}, ${TEST_DB} (owner ${APP_USER})`);
}

function consoleCmd() {
  log(`psql ${HOST}:${PORT}/${APP_DB} as ${APP_USER}`);
  run(bin('psql'), ['-h', HOST, '-p', PORT, '-U', APP_USER, '-d', APP_DB], {
    PGPASSWORD: APP_PASSWORD,
  });
}

/* ── entry point ──────────────────────────────────────────────────────────── */

const command = process.argv[2] ?? 'status';

switch (command) {
  case 'init':
    await init();
    break;
  case 'up':
    await up();
    break;
  case 'run':
    runForeground();
    break;
  case 'down':
    down();
    break;
  case 'status':
    process.exitCode = status();
    break;
  case 'ensure':
    if (!isInitialised()) await init();
    else if (!isRunning()) await up();
    break;
  case 'bootstrap':
    await bootstrap();
    break;
  case 'console':
    consoleCmd();
    break;
  case 'log':
    console.log(LOG_FILE);
    break;
  default:
    fail(`unknown command "${command}" (init|up|run|down|status|ensure|bootstrap|console|log)`);
}
