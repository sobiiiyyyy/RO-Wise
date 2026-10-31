#!/usr/bin/env node
/**
 * Environment doctor — verifies every tool the FYP needs is present and usable.
 *
 * Run it before a demo, after a machine change, or when a fresh teammate clones
 * the repository:   node scripts/doctor.mjs
 *
 * Exit code 0 when all REQUIRED checks pass; 1 otherwise. Docker is optional at
 * this stage and only warns.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const PGBIN = join(ROOT, '.tools', 'pg', 'pgsql', 'bin');
const VENV = join(ROOT, 'ai-service', '.venv', 'Scripts', 'python.exe');
const GH = join(process.env.LOCALAPPDATA ?? '', 'Programs', 'gh', 'bin', 'gh.exe');

const results = [];

/** Runs a command and returns trimmed stdout, or null when it fails. */
function capture(command, args, options = {}) {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      timeout: 20_000,
      stdio: ['ignore', 'pipe', 'ignore'],
      ...options,
    }).trim();
  } catch {
    return null;
  }
}

/**
 * Windows ships npm and the VS Code CLI as .cmd/.ps1 shims, which execFileSync
 * cannot launch directly. Try the .cmd wrapper, then the bare name via shell.
 */
function captureTool(name, args) {
  const direct = capture(`${name}.cmd`, args);
  if (direct !== null) return direct;
  return capture(name, args, { shell: true });
}

function check({ name, required = true, version, detail }) {
  results.push({ name, required, version: version ?? null, detail: detail ?? null });
}

function env(name) {
  const text = (() => {
    const path = join(ROOT, '.env');
    return existsSync(path) ? readFileSync(path, 'utf8') : '';
  })();
  const match = text.match(new RegExp(`^${name}=(.*)$`, 'm'));
  return match?.[1]?.trim() ?? null;
}

/* ── runtimes ─────────────────────────────────────────────────────────────── */
const node = process.version;
check({ name: 'Node.js', version: node, detail: node.replace('v', '').split('.')[0] >= 22 ? 'ok' : 'need >= 22.6' });

const npm = captureTool('npm', ['--version']);
check({ name: 'npm', version: npm });

const git = capture('git', ['--version']);
check({ name: 'Git', version: git?.replace('git version ', '') });

const python = capture(VENV, ['--version']);
check({
  name: 'Python (ai-service venv)',
  version: python?.replace('Python ', ''),
  detail: existsSync(VENV) ? 'ai-service/.venv' : 'run: python -m venv ai-service/.venv',
});

/* ── database ─────────────────────────────────────────────────────────────── */
const pgVersion = existsSync(join(PGBIN, 'postgres.exe'))
  ? capture(join(PGBIN, 'postgres.exe'), ['--version'])?.replace('postgres (PostgreSQL) ', '')
  : null;
check({
  name: 'PostgreSQL server',
  version: pgVersion,
  detail: pgVersion ? '.tools/pg/pgsql' : 'run: node scripts/fetch-postgres.mjs',
});

const ready = capture(join(PGBIN, 'pg_isready.exe'), ['-h', '127.0.0.1', '-p', '5432']);
check({
  name: 'PostgreSQL running',
  version: ready ? 'up' : null,
  detail: ready ? '127.0.0.1:5432' : 'run: npm run db:up',
});

// pgvector: present when the extension files are part of the installation.
const vectorInstalled = existsSync(join(ROOT, '.tools', 'pg', 'pgsql', 'share', 'extension', 'vector.control'));
check({
  name: 'pgvector extension',
  version: vectorInstalled ? 'files present' : null,
  detail: vectorInstalled ? 'CREATE EXTENSION vector' : 'run: node scripts/install-pgvector.mjs',
});

const psql = join(PGBIN, 'psql.exe');
const pgPassword = env('PG_APP_PASSWORD');
const extVersion = psql && pgPassword
  ? capture(psql, ['-h', '127.0.0.1', '-p', '5432', '-U', env('PG_APP_USER') ?? 'ro_wise_app', '-d', env('PG_DATABASE') ?? 'ro_wise', '-t', '-A', '-c', "select extversion from pg_extension where extname = 'vector'"], { env: { ...process.env, PGPASSWORD: pgPassword } })
  : null;
check({
  name: 'vector enabled in database',
  version: extVersion || null,
  detail: extVersion ? 'extension active' : 'run the migrations, or CREATE EXTENSION vector',
});

/* ── AI service dependencies ──────────────────────────────────────────────── */
const pyPackages = existsSync(VENV)
  ? capture(VENV, ['-c', 'import fastapi, uvicorn, psycopg, pgvector, httpx; print("ok")'])
  : null;
check({
  name: 'FastAPI stack',
  version: pyPackages === 'ok' ? 'installed' : null,
  detail: pyPackages === 'ok' ? 'ai-service/.venv' : 'run: pip install -r ai-service/requirements.txt',
});

/* ── tooling ──────────────────────────────────────────────────────────────── */
const gh = existsSync(GH) ? capture(GH, ['--version'])?.split('\n')[0] : captureTool('gh', ['--version'])?.split('\n')[0];
check({ name: 'GitHub CLI', version: gh?.replace('gh version ', '').split(' ')[0] });

const code = captureTool('code', ['--list-extensions']);
const wanted = ['dbaeumer.vscode-eslint', 'esbenp.prettier-vscode', 'bradlc.vscode-tailwindcss', 'ms-ossdata.vscode-pgsql'];
const missingExt = code ? wanted.filter((id) => !code.includes(id)) : wanted;
check({
  name: 'VS Code extensions',
  version: code ? `${wanted.length - missingExt.length}/${wanted.length}` : null,
  detail: code ? (missingExt.length ? `missing: ${missingExt.join(', ')}` : 'all installed') : 'VS Code CLI not on PATH',
});

// Docker Desktop installs its CLI outside PATH until a new shell is opened, so
// check the well-known location first and fall back to PATH.
const DOCKER_EXE = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Docker', 'Docker', 'resources', 'bin', 'docker.exe');
const dockerCmd = existsSync(DOCKER_EXE) ? DOCKER_EXE : 'docker';
const docker = capture(dockerCmd, ['--version']);
const dockerServer = docker ? capture(dockerCmd, ['info', '--format', '{{.ServerVersion}}']) : null;

check({
  name: 'Docker Desktop',
  required: false,
  version: docker?.replace('Docker version ', '').split(',')[0] ?? null,
  detail: docker ? 'installed' : 'optional now - run: scripts\\install-docker.ps1 (as Administrator)',
});

check({
  name: 'Docker engine',
  required: false,
  version: dockerServer ?? null,
  detail: dockerServer ? 'daemon reachable' : 'start Docker Desktop to run containers',
});

/* ── report ───────────────────────────────────────────────────────────────── */
const pad = (text, width) => String(text ?? '—').padEnd(width);
const pass = results.filter((r) => r.version);
const failed = results.filter((r) => r.required && !r.version);

console.log(`\n  RO-Wise environment doctor\n  ${'─'.repeat(78)}`);
console.log(`  ${pad('COMPONENT', 28)}${pad('VERSION', 18)}STATUS`);
console.log(`  ${'─'.repeat(78)}`);
for (const item of results) {
  const ok = Boolean(item.version);
  const status = ok ? 'OK' : item.required ? 'MISSING' : 'optional';
  const colour = ok ? '\u001b[32m' : item.required ? '\u001b[31m' : '\u001b[33m';
  console.log(`  ${pad(item.name, 28)}${pad(item.version ?? '—', 18)}${colour}${status}\u001b[0m`);
  if (!ok && item.detail) console.log(`  ${' '.repeat(46)}↳ ${item.detail}`);
}
console.log(`  ${'─'.repeat(78)}`);
console.log(`  ${pass.length}/${results.length} checks passed\n`);

if (failed.length > 0) {
  console.error(`  ${failed.length} required component(s) missing — see instructions above.\n`);
  process.exitCode = 1;
}
