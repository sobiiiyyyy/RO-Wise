import { describe, expect, it } from 'vitest';
import { convert, UNIT_CATEGORIES, findUnit } from '@ro-wise/shared';

/**
 * Conversion test vectors.
 *
 * Round-trip tests catch asymmetric factor/offset mistakes; the fixed vectors catch
 * a wrong factor that still round-trips correctly (a ratio error is invisible to a
 * round trip). Both are needed.
 */

/** Asserts a conversion produces `expected` within floating-point tolerance. */
function expectConversion(value: number, from: string, to: string, expected: number, tolerance = 1e-6) {
  const outcome = convert(value, from, to);
  expect(outcome.ok).toBe(true);
  if (!outcome.ok) return;
  expect(Math.abs(outcome.result - expected)).toBeLessThan(tolerance);
}

describe('registry integrity', () => {
  it('has unique symbols across all categories', () => {
    const symbols = UNIT_CATEGORIES.flatMap((category) => category.units.map((unit) => unit.unit));
    expect(new Set(symbols).size).toBe(symbols.length);
  });

  it('declares the base unit of each category as a member of that category', () => {
    for (const category of UNIT_CATEGORIES) {
      const found = findUnit(category.baseUnit);
      expect(found, `base unit ${category.baseUnit} missing`).not.toBeNull();
      expect(found?.category.key).toBe(category.key);
      // The base unit must have factor 1 and no offset, or "base" means nothing.
      if (category.key !== 'temperature') {
        expect(found?.definition.factor).toBe(1);
      }
    }
  });

  it('converts a unit to itself without change', () => {
    for (const category of UNIT_CATEGORIES) {
      for (const unit of category.units) {
        expectConversion(42.5, unit.unit, unit.unit, 42.5, 1e-9);
      }
    }
  });
});

describe('pressure', () => {
  it('converts bar to psi (the number every RO operator knows)', () => {
    expectConversion(1, 'bar', 'psi', 14.503773773, 1e-6);
  });

  it('converts psi to bar', () => {
    expectConversion(100, 'psi', 'bar', 6.894757293, 1e-6);
  });

  it('converts MPa to bar', () => {
    expectConversion(1, 'MPa', 'bar', 10, 1e-9);
  });

  it('converts kgf/cm2 to bar', () => {
    expectConversion(1, 'kgf/cm2', 'bar', 0.980665, 1e-9);
  });

  it('round-trips bar -> psi -> bar', () => {
    const psi = convert(25, 'bar', 'psi');
    expect(psi.ok).toBe(true);
    if (!psi.ok) return;
    expectConversion(psi.result, 'psi', 'bar', 25, 1e-9);
  });
});

describe('flow', () => {
  it('converts m3/h to L/min', () => {
    expectConversion(1, 'm3/h', 'L/min', 16.6666666667, 1e-6);
  });

  it('converts m3/h to gpm', () => {
    // The sanity check every plant engineer does in their head.
    expectConversion(1, 'm3/h', 'gpm', 4.402867539, 1e-6);
  });

  it('converts gpm to m3/h', () => {
    expectConversion(100, 'gpm', 'm3/h', 22.712470704, 1e-6);
  });

  it('converts m3/d to m3/h', () => {
    expectConversion(480, 'm3/d', 'm3/h', 20, 1e-9);
  });

  it('converts L/s to m3/h', () => {
    expectConversion(1, 'L/s', 'm3/h', 3.6, 1e-9);
  });

  it('round-trips m3/h -> gpm -> m3/h', () => {
    const gpm = convert(50, 'm3/h', 'gpm');
    expect(gpm.ok).toBe(true);
    if (!gpm.ok) return;
    expectConversion(gpm.result, 'gpm', 'm3/h', 50, 1e-9);
  });
});

describe('concentration', () => {
  it('treats mg/L and ppm as identical in water', () => {
    expectConversion(250, 'mg/L', 'ppm', 250, 1e-9);
  });

  it('converts ug/L to mg/L', () => {
    expectConversion(1500, 'ug/L', 'mg/L', 1.5, 1e-9);
  });

  it('converts g/L to mg/L', () => {
    expectConversion(0.5, 'g/L', 'mg/L', 500, 1e-9);
  });

  it('converts g/m3 to mg/L', () => {
    expectConversion(1, 'g/m3', 'mg/L', 1, 1e-9);
  });
});

describe('conductivity', () => {
  it('converts uS/cm to mS/cm', () => {
    expectConversion(1850, 'uS/cm', 'mS/cm', 1.85, 1e-9);
  });

  it('converts uS/cm to uS/m', () => {
    expectConversion(1, 'uS/cm', 'uS/m', 100, 1e-9);
  });

  it('converts S/m to uS/cm', () => {
    expectConversion(0.185, 'S/m', 'uS/cm', 1850, 1e-6);
  });

  it('round-trips uS/cm -> mS/cm -> uS/cm', () => {
    const ms = convert(1250.4, 'uS/cm', 'mS/cm');
    expect(ms.ok).toBe(true);
    if (!ms.ok) return;
    expectConversion(ms.result, 'mS/cm', 'uS/cm', 1250.4, 1e-6);
  });
});

describe('temperature — the only quantity with an offset', () => {
  it('converts Celsius to Fahrenheit', () => {
    expectConversion(25, 'degC', 'degF', 77, 1e-9);
  });

  it('converts Fahrenheit to Celsius', () => {
    expectConversion(77, 'degF', 'degC', 25, 1e-9);
  });

  it('converts the freezing point exactly', () => {
    expectConversion(0, 'degC', 'degF', 32, 1e-9);
    expectConversion(32, 'degF', 'degC', 0, 1e-9);
  });

  it('converts Celsius to kelvin', () => {
    expectConversion(0, 'degC', 'K', 273.15, 1e-9);
  });

  it('round-trips degC -> degF -> degC across the useful range', () => {
    for (const celsius of [-5, 0, 15, 25, 35, 50, 80]) {
      const fahrenheit = convert(celsius, 'degC', 'degF');
      expect(fahrenheit.ok).toBe(true);
      if (!fahrenheit.ok) return;
      expectConversion(fahrenheit.result, 'degF', 'degC', celsius, 1e-9);
    }
  });
});

describe('volume and mass', () => {
  it('converts m3 to L', () => {
    expectConversion(2.5, 'm3', 'L', 2500, 1e-9);
  });

  it('converts US gallons to litres', () => {
    expectConversion(1, 'US gal', 'L', 3.785411784, 1e-9);
  });

  it('converts lb to kg', () => {
    expectConversion(1, 'lb', 'kg', 0.45359237, 1e-9);
  });

  it('converts kg to g', () => {
    expectConversion(2, 'kg', 'g', 2000, 1e-9);
  });
});

describe('failure modes', () => {
  it('refuses an unknown unit', () => {
    const outcome = convert(1, 'bar', 'furlongs');
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe('UNKNOWN_UNIT');
  });

  it('refuses to mix categories', () => {
    const outcome = convert(1, 'bar', 'mg/L');
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe('CATEGORY_MISMATCH');
  });

  it('reports the category of a successful conversion', () => {
    const outcome = convert(1, 'bar', 'psi');
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.category).toBe('pressure');
  });
});
