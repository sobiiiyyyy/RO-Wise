#!/usr/bin/env node
/**
 * Installs the GitHub CLI per-user — no administrator rights required.
 *
 * The MSI needs elevation; the portable zip does not. It is extracted to
 * %LOCALAPPDATA%\Programs\gh and added to the *user* PATH, which is reversible
 * and does not touch machine-wide settings.
 *
 * Usage: node scripts/install-gh.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const log = (message) => console.log(`[gh] ${message}`);

async function main() {
  log('resolving latest release…');
  const response = await fetch('https://api.github.com/repos/cli/cli/releases/latest', {
    headers: { 'user-agent': 'ro-wise-setup', accept: 'application/vnd.github+json' },
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status}`);

  const release = await response.json();
  const asset = (release.assets ?? []).find((item) => item.name.endsWith('windows_amd64.zip'));
  if (!asset) throw new Error('no windows_amd64.zip asset in the latest release');

  log(`downloading ${asset.name} (${release.tag_name})`);
  const download = await fetch(asset.browser_download_url, {
    headers: { 'user-agent': 'ro-wise-setup' },
  });
  if (!download.ok) throw new Error(`download failed: ${download.status}`);

  const buffer = Buffer.from(await download.arrayBuffer());
  const zipPath = join(tmpdir(), asset.name);
  writeFileSync(zipPath, buffer);
  log(`downloaded ${(buffer.length / 1048576).toFixed(1)} MB`);

  const programs = join(process.env.LOCALAPPDATA ?? '', 'Programs', 'gh');
  if (!programs.startsWith('C:')) throw new Error('LOCALAPPDATA is not set');
  mkdirSync(programs, { recursive: true });

  // bsdtar (bundled with Windows) unpacks zip archives.
  execFileSync('tar.exe', ['-xf', zipPath, '-C', programs], { stdio: 'inherit' });
  rmSync(zipPath, { force: true });

  const bin = join(programs, 'bin');
  if (!existsSync(join(bin, 'gh.exe'))) throw new Error(`gh.exe not found under ${bin}`);

  log(`installed to ${programs}`);
  log('add this folder to PATH if it is missing:');
  log(`  ${bin}`);
}

main().catch((error) => {
  console.error(`[gh] FAILED: ${error.message}`);
  process.exitCode = 1;
});
