#!/usr/bin/env node
/**
 * Fetches the official PostgreSQL Windows x64 **binaries** distribution from EDB.
 *
 * Why this instead of an installer:
 *   - no administrator rights, no UAC prompt, no Windows service
 *   - no system-wide side effects; the whole server lives under .tools/pg
 *   - same binaries, same <17.11> version the project targets
 *
 * Usage:  node scripts/fetch-postgres.mjs [--version 17.11-1] [--force]
 */
import { createWriteStream } from 'node:fs';
import { mkdir, rename, stat, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const DEFAULT_VERSION = '17.11-1';
const args = process.argv.slice(2);
const version = args.includes('--version') ? args[args.indexOf('--version') + 1] : DEFAULT_VERSION;
const force = args.includes('--force');

const root = process.cwd();
const toolsDir = join(root, '.tools', 'pg');
const zipName = `postgresql-${version}-windows-x64-binaries.zip`;
const zipPath = join(toolsDir, zipName);
const partPath = `${zipPath}.part`;
const url = `https://get.enterprisedb.com/postgresql/${zipName}`;

const mb = (n) => (n / 1048576).toFixed(1);

async function existing(file) {
  try {
    return (await stat(file)).size;
  } catch {
    return 0;
  }
}

async function main() {
  await mkdir(dirname(zipPath), { recursive: true });

  const already = await existing(zipPath);
  if (already > 0 && !force) {
    console.log(`[pg-fetch] already present: ${zipPath} (${mb(already)} MB)`);
    return;
  }

  console.log(`[pg-fetch] downloading ${url}`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
  if (!res.body) throw new Error('empty response body');

  const total = Number(res.headers.get('content-length') || 0);
  console.log(`[pg-fetch] size: ${mb(total)} MB`);

  let received = 0;
  let lastPct = -1;
  const started = Date.now();
  const progress = new TransformStream({
    transform(chunk, controller) {
      received += chunk.byteLength;
      const pct = total ? Math.floor((received / total) * 100) : 0;
      if (pct >= lastPct + 10) {
        lastPct = pct;
        const secs = (Date.now() - started) / 1000;
        console.log(
          `[pg-fetch] ${String(pct).padStart(3)}%  ${mb(received)}/${mb(total)} MB  ` +
            `${(received / 1048576 / secs).toFixed(2)} MB/s`
        );
      }
      controller.enqueue(chunk);
    },
  });

  await pipeline(Readable.fromWeb(res.body), progress, createWriteStream(partPath));

  const got = await existing(partPath);
  if (total && got !== total) {
    throw new Error(`size mismatch: expected ${total}, got ${got}`);
  }
  await rename(partPath, zipPath);
  console.log(`[pg-fetch] saved ${zipPath} (${mb(got)} MB)`);
}

main().catch(async (err) => {
  await unlink(partPath).catch(() => {});
  console.error(`[pg-fetch] FAILED: ${err.message}`);
  process.exitCode = 1;
});
