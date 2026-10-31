/**
 * Minimal .env loader with *override* semantics, for the plain-JS tooling
 * scripts (database lifecycle, migrations, seeds).
 *
 * Node's built-in loader deliberately keeps pre-existing environment variables,
 * which lets a stale exported value silently win over the project's own file.
 */
import { existsSync, readFileSync } from 'node:fs';

export function loadDotEnv(path, override = true) {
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
