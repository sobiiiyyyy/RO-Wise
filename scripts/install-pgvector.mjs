#!/usr/bin/env node
/**
 * Installs the `vector` (pgvector) extension into the project's local PostgreSQL.
 *
 * Why this is a download and not a build:
 *   pgvector has no official Windows build, and compiling it needs MSVC build
 *   tools + the PostgreSQL headers — an administrator-level install we do not
 *   have. This pulls the widely used community prebuild for the exact server
 *   version and drops the files into the existing pgsql tree.
 *
 * The binary is UNOFFICIAL. It loads into the postgres process, so treat the
 * provenance as part of the risk register: when FYP-II moves to Docker, the
 * extension comes from the official `pgvector/pgvector` image instead.
 *
 * Usage: node scripts/install-pgvector.mjs [--pg 17] [--version 0.8.6]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const PG_MAJOR = arg('pg', '17');
const VECTOR_VERSION = arg('version', '0.8.6');
const REPO = 'andreiramani/pgvector_pgsql_windows';
const PGHOME = resolve(process.cwd(), '.tools', 'pg', 'pgsql');

const log = (message) => console.log(`[pgvector] ${message}`);

async function findAssetUrl() {
  const response = await fetch(`https://api.github.com/repos/${REPO}/releases`, {
    headers: { 'user-agent': 'ro-wise-setup', accept: 'application/vnd.github+json' },
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status}`);

  const releases = await response.json();
  const wanted = `vector.v${VECTOR_VERSION}-pg${PG_MAJOR}.zip`;
  for (const release of releases) {
    for (const asset of release.assets ?? []) {
      if (asset.name === wanted) return asset.browser_download_url;
    }
  }
  throw new Error(`no release asset named ${wanted}`);
}

async function main() {
  const url = await findAssetUrl();
  log(`downloading ${url}`);

  const response = await fetch(url, { headers: { 'user-agent': 'ro-wise-setup' } });
  if (!response.ok) throw new Error(`download failed: ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());

  const workDir = mkdtempSync(join(tmpdir(), 'pgvector-'));
  const zipPath = join(workDir, 'vector.zip');
  writeFileSync(zipPath, buffer);
  log(`downloaded ${(buffer.length / 1024).toFixed(0)} KB`);

  // bsdtar ships with Windows and unpacks zip archives.
  execFileSync('tar.exe', ['-xf', zipPath, '-C', workDir], { stdio: 'inherit' });

  // The archive layout varies between releases: either lib/ + share/extension/,
  // or a single folder holding both. Find vector.control and mirror its tree.
  const control = join(workDir, 'share', 'extension', 'vector.control');
  const root = statSync(control, { throwIfNoEntry: false }) ? workDir : findControlRoot(workDir);

  for (const part of ['lib', 'share']) {
    const source = join(root, part);
    if (!statSync(source, { throwIfNoEntry: false })) continue;
    mkdirSync(join(PGHOME, part), { recursive: true });
    log(`copying ${part}/ → ${join(PGHOME, part)}`);
    execFileSync(
      'cmd.exe',
      ['/c', 'xcopy', source, join(PGHOME, part), '/E', '/Y', '/I', '/Q'],
      { stdio: 'inherit' }
    );
  }

  rmSync(workDir, { recursive: true, force: true });
  log('files installed. Next: restart PostgreSQL, then CREATE EXTENSION vector;');
}

function findControlRoot(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const candidate = join(dir, entry.name);
    if (statSync(join(candidate, 'share', 'extension', 'vector.control'), { throwIfNoEntry: false })) {
      return candidate;
    }
    const nested = findControlRoot(candidate);
    if (nested) return nested;
  }
  throw new Error('vector.control not found in the archive');
}

main().catch((error) => {
  console.error(`[pgvector] FAILED: ${error.message}`);
  process.exitCode = 1;
});
