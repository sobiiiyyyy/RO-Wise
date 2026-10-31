#!/usr/bin/env node
/**
 * Creates `.env` from `.env.example` with freshly generated secrets.
 *
 * Idempotent: if `.env` already exists it is left untouched unless --force is passed.
 * Run: npm run setup
 */
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const ENV_PATH = join(ROOT, '.env');
const EXAMPLE_PATH = join(ROOT, '.env.example');
const force = process.argv.includes('--force');

/** URL-safe alphanumeric so passwords never need percent-encoding inside a connection string. */
function randomToken(bytes) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const buf = randomBytes(bytes);
  let out = '';
  for (const byte of buf) out += alphabet[byte % alphabet.length];
  return out;
}

async function main() {
  if (existsSync(ENV_PATH) && !force) {
    console.log('[setup] .env already exists — leaving it alone (use --force to regenerate)');
    return;
  }

  const appPassword = randomToken(24);
  const superPassword = randomToken(24);
  const accessSecret = randomBytes(48).toString('base64url');

  const template = await readFile(EXAMPLE_PATH, 'utf8');
  const rendered = template
    .replaceAll('__APP_PASSWORD__', appPassword)
    .replaceAll('__SUPER_PASSWORD__', superPassword)
    .replaceAll('__JWT_ACCESS_SECRET__', accessSecret);

  if (rendered.includes('__')) {
    throw new Error('unreplaced placeholder left in .env — check .env.example');
  }

  await writeFile(ENV_PATH, rendered, 'utf8');
  console.log('[setup] wrote .env with generated credentials');
  console.log('[setup] next: npm run db:init && npm run db:migrate && npm run db:seed');
}

main().catch((err) => {
  console.error(`[setup] FAILED: ${err.message}`);
  process.exitCode = 1;
});
