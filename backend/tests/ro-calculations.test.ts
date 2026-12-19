import { calculateDosing, calculateRoPerformance, saltRejectionPct } from '@ro-wise/shared';
import { describe, expect, it } from 'vitest';

/**
 * Hand-checked reference cases for the RO and dosing formulas (docs/CALC_SPEC.md §7).
 * Each expected value is worked out by hand in the comment beside it.
 */

describe('calculateRoPerformance', () => {
  const base = {
    feedFlowM3h: 100,
    permeateFlowM3h: 75,
    feedTdsMgL: 2000,
    permeateTdsMgL: 40,
    feedPressureBar: 15,
    concentratePressureBar: 13,
    permeatePressureBar: 0.5,
    membraneElements: 84,
    areaPerElementM2: 37,
  };

  it('computes recovery, concentrate flow and concentration factor', () => {
    const result = calculateRoPerformance(base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.recoveryPct).toBe(75); // 75 / 100
    expect(result.value.concentrateFlowM3h).toBe(25); // 100 − 75
    expect(result.value.concentrationFactor).toBe(4); // 1 / (1 − 0.75)
  });

  it('computes rejection, passage and concentrate TDS by mass balance', () => {
    const result = calculateRoPerformance(base);
    if (!result.ok) throw new Error(result.reason);
    expect(result.value.saltRejectionPct).toBe(98); // 1 − 40/2000
    expect(result.value.saltPassagePct).toBe(2);
    // (100·2000 − 75·40) / 25 = (200000 − 3000) / 25 = 7880
    expect(result.value.concentrateTdsMgL).toBe(7880);
    // 75 · (2000 − 40) · 24 / 1000 = 3528 kg/day
    expect(result.value.saltRemovedKgPerDay).toBe(3528);
  });

  it('computes ΔP, TMP and average flux', () => {
    const result = calculateRoPerformance(base);
    if (!result.ok) throw new Error(result.reason);
    expect(result.value.differentialPressureBar).toBe(2); // 15 − 13
    expect(result.value.transmembranePressureBar).toBe(13.5); // (15+13)/2 − 0.5
    // 75 000 L/h / (84 × 37 m²) = 24.13 LMH
    expect(result.value.averageFluxLmh).toBeCloseTo(24.13, 2);
  });

  it('omits outputs whose inputs are missing', () => {
    const result = calculateRoPerformance({ feedFlowM3h: 10, permeateFlowM3h: 4 });
    if (!result.ok) throw new Error(result.reason);
    expect(result.value.recoveryPct).toBe(40);
    expect(result.value.saltRejectionPct).toBeNull();
    expect(result.value.differentialPressureBar).toBeNull();
    expect(result.value.averageFluxLmh).toBeNull();
  });

  it('refuses physically impossible inputs instead of returning NaN', () => {
    expect(calculateRoPerformance({ feedFlowM3h: 10, permeateFlowM3h: 12 }).ok).toBe(false);
    expect(
      calculateRoPerformance({ feedFlowM3h: 10, permeateFlowM3h: 5, feedTdsMgL: 100, permeateTdsMgL: 150 }).ok
    ).toBe(false);
  });

  it('saltRejectionPct guards its inputs', () => {
    expect(saltRejectionPct(1000, 20)).toBe(98);
    expect(saltRejectionPct(0, 20)).toBeNull();
    expect(saltRejectionPct(100, 200)).toBeNull();
  });
});

describe('calculateDosing', () => {
  it('converts a product-basis dose into pump and daily quantities', () => {
    // 3 mg/L × 100 m³/h = 300 g/h product = 0.3 kg/h; ÷ 1.27 kg/L = 0.2362 L/h
    const result = calculateDosing({
      flowM3h: 100,
      doseMgL: 3,
      doseBasis: 'product',
      productStrengthPct: 50,
      densityKgL: 1.27,
      solutionStrengthPct: 100,
      operatingHoursPerDay: 24,
      stockKg: 72,
      pricePerKg: 2.5,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.value.productKgPerHour).toBe(0.3);
    expect(result.value.activeGramsPerHour).toBe(150); // 50 % active
    expect(result.value.productLitresPerHour).toBeCloseTo(0.2362, 4);
    expect(result.value.productKgPerDay).toBe(7.2);
    expect(result.value.daysOfStock).toBe(10); // 72 / 7.2
    expect(result.value.costPerDay).toBe(18); // 7.2 × 2.5
  });

  it('scales an active-basis dose by product strength', () => {
    // 2 mg/L active of a 38 % product = 5.263 mg/L product; × 50 m³/h = 263.2 g/h
    const result = calculateDosing({
      flowM3h: 50,
      doseMgL: 2,
      doseBasis: 'active',
      productStrengthPct: 38,
      densityKgL: 1.36,
      solutionStrengthPct: 100,
      operatingHoursPerDay: 24,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.value.productDoseMgL).toBeCloseTo(5.263, 3);
    expect(result.value.activeGramsPerHour).toBeCloseTo(100, 3); // 2 × 50
    expect(result.value.productKgPerHour).toBeCloseTo(0.2632, 4);
  });

  it('dilution in the day tank raises the pump rate proportionally', () => {
    const neat = calculateDosing({
      flowM3h: 100, doseMgL: 3, doseBasis: 'product', productStrengthPct: 50, densityKgL: 1.2,
      solutionStrengthPct: 100, operatingHoursPerDay: 24,
    });
    const diluted = calculateDosing({
      flowM3h: 100, doseMgL: 3, doseBasis: 'product', productStrengthPct: 50, densityKgL: 1.2,
      solutionStrengthPct: 10, operatingHoursPerDay: 24,
    });
    if (!neat.ok || !diluted.ok) throw new Error('unexpected failure');
    expect(diluted.value.pumpLitresPerHour).toBeCloseTo(neat.value.pumpLitresPerHour * 10, 3);
    expect(diluted.value.pumpMillilitresPerMinute).toBeCloseTo((diluted.value.pumpLitresPerHour * 1000) / 60, 1);
  });

  it('rejects an impossible strength', () => {
    const result = calculateDosing({
      flowM3h: 100, doseMgL: 3, doseBasis: 'product', productStrengthPct: 0, densityKgL: 1.2,
      solutionStrengthPct: 100, operatingHoursPerDay: 24,
    });
    expect(result.ok).toBe(false);
  });
});
