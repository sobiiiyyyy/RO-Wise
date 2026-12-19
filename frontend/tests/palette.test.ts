import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { palette } from '@/lib/palette';

/** palette.ts mirrors CSS tokens for chart/3D code; this keeps the two in lockstep. */
// happy-dom gives import.meta.url a non-file scheme, so resolve from the workspace root.
const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8');
const token = (name: string) => css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1]?.toLowerCase();

describe('palette mirror', () => {
  it.each([
    ['brand', palette.accent],
    ['ink', palette.ink],
    ['indigo', palette.indigo],
    ['violet', palette.violet],
    ['rose', palette.rose],
  ] as const)('matches the %s ramp in index.css', (ramp, values) => {
    for (const [step, hex] of Object.entries(values)) {
      expect(token(`${ramp}-${step}`), `${ramp}-${step}`).toBe(hex.toLowerCase());
    }
  });

  it('matches the rail and status tokens', () => {
    expect(token('rail')).toBe(palette.rail);
    expect(token('rail-raised')).toBe(palette.railRaised);
    expect(token('green-700')).toBe(palette.success);
    expect(token('amber-600')).toBe(palette.warning);
    expect(token('red-600')).toBe(palette.danger);
  });
});
