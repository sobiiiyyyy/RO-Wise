import { existsSync, readFileSync } from 'node:fs';

/**
 * Minimal .env loader with *override* semantics.
 *
 * Node's built-in `--env-file` deliberately does not overwrite variables that
 * already exist in the process environment. For a self-contained student
 * project the file must win: a stale exported DATABASE_URL from a previous
 * session silently pointing at an old password is a genuinely nasty bug.
 *
 * Supports `KEY=value`, `KEY="value"`, comments and blank lines. No expansion —
 * keep the file dumb and predictable.
 */
export function loadDotEnv(path: string, override = true): void {
  if (!existsSync(path)) return;

  const content = readFileSync(path, 'utf8');

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const separator = line.indexOf('=');
    if (separator <= 0) continue;

    const key = line.slice(0, separator).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = line.slice(separator + 1).trim();
    const quoted =
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"));
    if (quoted && value.length >= 2) value = value.slice(1, -1);

    if (!override && process.env[key] !== undefined) continue;
    process.env[key] = value;
  }
}
