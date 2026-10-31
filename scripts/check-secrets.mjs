#!/usr/bin/env node
/**
 * Secret guard — fails the build if a credential is ever committed.
 *
 * `.gitignore` protects files that are *supposed* to hold secrets (.env). It does
 * nothing about a key pasted into a source file, a config example, or a test
 * fixture. This scans the committed tree for the patterns that actually leak in
 * practice and explains how to fix each one.
 *
 * Run standalone:  node scripts/check-secrets.mjs
 * Runs in:         npm run verify
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { extname } from 'node:path';

/** Binary/media files are skipped: no secrets, and they break text scanning. */
const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.ico', '.webp', '.pdf', '.zip', '.gz',
  '.woff', '.woff2', '.ttf', '.eot', '.mp4', '.mp3', '.sqlite', '.exe', '.dll', '.node',
]);

/** Files that legitimately contain placeholder-looking values. */
const ALLOWLIST = new Set(['.env.example', 'scripts/check-secrets.mjs', 'docs/TOOLCHAIN.md']);

const RULES = [
  {
    name: 'Private key block',
    pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
    hint: 'Remove the key, rotate it, and load it from .env at runtime.',
  },
  {
    name: 'AWS access key id',
    pattern: /\bAKIA[0-9A-Z]{16}\b/,
    hint: 'Rotate the key in IAM and move it to .env (which is git-ignored).',
  },
  {
    name: 'Google API key',
    pattern: /\bAIza[0-9A-Za-z_-]{35}\b/,
    hint: 'Restrict and rotate the key in Google Cloud Console.',
  },
  {
    name: 'OpenAI-style key',
    pattern: /\bsk-(?:proj-|live-)?[A-Za-z0-9_-]{20,}\b/,
    hint: 'Rotate the key and put it in .env as OPENAI_API_KEY.',
  },
  {
    name: 'GitHub token',
    pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{50,}\b/,
    hint: 'Revoke the token in GitHub settings, then re-issue.',
  },
  {
    name: 'Slack token',
    pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/,
    hint: 'Revoke the token in the Slack app settings.',
  },
  {
    name: 'Hardcoded credential assignment',
    // e.g. API_KEY = "abcdef1234567890" — a long literal assigned to a
    // secret-sounding name. Placeholders such as __APP_PASSWORD__ or 'changeme'
    // are excluded because they are shorter than 16 characters or use a known
    // placeholder shape.
    pattern:
      /(?:api[_-]?key|secret[_-]?key|password|passwd|client[_-]?secret|access[_-]?token)\s*[:=]\s*['"`](?![<${%])(?!.*(?:change|placeholder|example|dummy|xxx|todo))([^'"`\s]{16,})['"`]/i,
    hint: 'Read it from process.env at runtime; never inline a literal secret.',
  },
  {
    name: 'Connection string with inline password',
    pattern: /postgres(?:ql)?:\/\/[^:\s]+:(?!<|\$\{|%|\*|\.\.\.)[^@\s]{8,}@/i,
    hint: 'Build the URL from PG_* environment values instead of hardcoding it.',
  },
];

function trackedFiles() {
  // `git grep` is faster, but listing is clearer about what was scanned.
  return execFileSync('git', ['ls-files'], { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function looksBinary(path) {
  if (BINARY_EXTENSIONS.has(extname(path).toLowerCase())) return true;
  try {
    const stat = statSync(path);
    if (!stat.isFile()) return true;
    const buffer = readFileSync(path);
    return buffer.subarray(0, 4000).includes(0);
  } catch {
    return true;
  }
}

const findings = [];
let scanned = 0;

for (const file of trackedFiles()) {
  if (ALLOWLIST.has(file) || looksBinary(file)) continue;

  let content;
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    continue;
  }

  scanned += 1;
  const lines = content.split(/\r?\n/);

  for (const [index, line] of lines.entries()) {
    // Explicit, reviewable suppression: a pytest-style marker on the same line or
    // the line above. Test fixtures and documentation examples use it; production
    // code should never need to.
    const previous = lines[index - 1] ?? '';
    if (line.includes('secrets-allow') || previous.includes('secrets-allow')) continue;

    for (const rule of RULES) {
      if (rule.pattern.test(line)) {
        findings.push({ file, line: index + 1, rule: rule.name, hint: rule.hint, excerpt: line.trim().slice(0, 90) });
        break; // one finding per line is enough
      }
    }
  }
}

if (findings.length === 0) {
  console.log(`[secrets] clean — ${scanned} text files scanned, 0 findings`);
  process.exit(0);
}

console.error(`\n[secrets] ${findings.length} potential credential(s) found in tracked files:\n`);
for (const f of findings) {
  console.error(`  ${f.file}:${f.line}  (${f.rule})`);
  console.error(`    ${f.excerpt}`);
  console.error(`    fix: ${f.hint}\n`);
}
console.error('Secrets belong in .env (git-ignored) or a secret manager — never in the repo.\n');
process.exitCode = 1;
