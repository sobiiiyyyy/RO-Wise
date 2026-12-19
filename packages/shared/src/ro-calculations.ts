import { z } from 'zod';

/**
 * RO performance and chemical-dosing calculation engine (FYP-I "initial validated
 * dosing and RO calculation engine").
 *
 * Pure functions, shared by both tiers: the API is the system of record for a
 * calculation, and the UI can preview the same numbers instantly without a second
 * implementation drifting from the first.
 *
 * Every formula is a textbook mass-balance or definition — see docs/CALC_SPEC.md §7
 * for the derivation and source of each (DuPont FilmTec Technical Manual; AWWA M46;
 * Wilf 2005). Nothing here recommends a dose: dosing takes the dose the engineer
 * specifies and converts it into pump and stock quantities.
 */

const round = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/** A calculation never returns NaN/Infinity — an impossible input is a typed failure. */
export type CalcResult<T> = { ok: true; value: T } | { ok: false; reason: string; field?: string };

const fail = (reason: string, field?: string): { ok: false; reason: string; field?: string } =>
  field === undefined ? { ok: false, reason } : { ok: false, reason, field };

/* ═══════════════════════════════ RO performance ═══════════════════════════════ */

/**
 * Inputs follow plant log-sheet conventions:
 *   flows in m³/h, concentrations as TDS in mg/L, pressures in bar.
 * Only feed + permeate flow are needed for recovery; TDS values enable rejection;
 * pressures enable ΔP; membrane area enables flux. Missing inputs simply omit the
 * corresponding outputs.
 */
const positiveNumber = (label: string) =>
  z.coerce.number().finite(`${label} must be a number`).positive(`${label} must be greater than zero`);

const nonNegative = (label: string) =>
  z.coerce.number().finite(`${label} must be a number`).min(0, `${label} cannot be negative`);

const optionalOf = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' || value === null ? undefined : value), schema.optional());

export const roPerformanceSchema = z
  .object({
    feedFlowM3h: positiveNumber('Feed flow').max(100_000),
    permeateFlowM3h: positiveNumber('Permeate flow').max(100_000),
    feedTdsMgL: optionalOf(positiveNumber('Feed TDS').max(100_000)),
    permeateTdsMgL: optionalOf(nonNegative('Permeate TDS').max(100_000)),
    feedPressureBar: optionalOf(positiveNumber('Feed pressure').max(120)),
    concentratePressureBar: optionalOf(nonNegative('Concentrate pressure').max(120)),
    permeatePressureBar: optionalOf(nonNegative('Permeate pressure').max(120)),
    membraneElements: optionalOf(z.coerce.number().int().positive().max(10_000)),
    areaPerElementM2: optionalOf(positiveNumber('Area per element').max(100)),
  })
  .refine((input) => input.permeateFlowM3h < input.feedFlowM3h, {
    message: 'Permeate flow must be less than feed flow',
    path: ['permeateFlowM3h'],
  })
  .refine(
    (input) =>
      input.feedTdsMgL === undefined ||
      input.permeateTdsMgL === undefined ||
      input.permeateTdsMgL < input.feedTdsMgL,
    { message: 'Permeate TDS must be lower than feed TDS', path: ['permeateTdsMgL'] }
  )
  .refine(
    (input) =>
      input.feedPressureBar === undefined ||
      input.concentratePressureBar === undefined ||
      input.concentratePressureBar <= input.feedPressureBar,
    { message: 'Concentrate pressure cannot exceed feed pressure', path: ['concentratePressureBar'] }
  );

export type RoPerformanceInput = z.infer<typeof roPerformanceSchema>;

export interface RoPerformanceResult {
  concentrateFlowM3h: number;
  /** Recovery = Qp / Qf × 100 */
  recoveryPct: number;
  /** CF = 1 / (1 − R) */
  concentrationFactor: number;
  /** Rejection = (1 − Cp / Cf) × 100 */
  saltRejectionPct: number | null;
  /** Passage = Cp / Cf × 100 */
  saltPassagePct: number | null;
  /** Mass balance: Cc = (Qf·Cf − Qp·Cp) / Qc */
  concentrateTdsMgL: number | null;
  /** ΔP = Pfeed − Pconcentrate */
  differentialPressureBar: number | null;
  /** Transmembrane pressure, simplified: (Pf + Pc)/2 − Pp */
  transmembranePressureBar: number | null;
  /** Average flux J = Qp·1000 / A (L/m²·h) */
  averageFluxLmh: number | null;
  /** Salt kept out of the permeate, kg/day = Qp·(Cf − Cp) × 24 / 1000 */
  saltRemovedKgPerDay: number | null;
}

export function calculateRoPerformance(input: RoPerformanceInput): CalcResult<RoPerformanceResult> {
  const { feedFlowM3h: qf, permeateFlowM3h: qp } = input;
  if (!(qf > 0)) return fail('Feed flow must be greater than zero', 'feedFlowM3h');
  if (!(qp > 0) || qp >= qf) return fail('Permeate flow must be between zero and feed flow', 'permeateFlowM3h');

  const qc = qf - qp;
  const recovery = qp / qf;

  let rejection: number | null = null;
  let passage: number | null = null;
  let concentrateTds: number | null = null;
  let saltRemoved: number | null = null;

  if (input.feedTdsMgL !== undefined && input.permeateTdsMgL !== undefined) {
    const cf = input.feedTdsMgL;
    const cp = input.permeateTdsMgL;
    if (cp >= cf) return fail('Permeate TDS must be lower than feed TDS', 'permeateTdsMgL');
    passage = cp / cf;
    rejection = 1 - passage;
    concentrateTds = (qf * cf - qp * cp) / qc;
    // Salt kept out of the permeate: Qp·(Cf − Cp). mg/L × m³/h = g/h → ×24/1000 = kg/day.
    saltRemoved = (qp * (cf - cp) * 24) / 1000;
  }

  let dp: number | null = null;
  let tmp: number | null = null;
  if (input.feedPressureBar !== undefined && input.concentratePressureBar !== undefined) {
    dp = input.feedPressureBar - input.concentratePressureBar;
    tmp = (input.feedPressureBar + input.concentratePressureBar) / 2 - (input.permeatePressureBar ?? 0);
  }

  let flux: number | null = null;
  if (input.membraneElements !== undefined && input.areaPerElementM2 !== undefined) {
    flux = (qp * 1000) / (input.membraneElements * input.areaPerElementM2);
  }

  return {
    ok: true,
    value: {
      concentrateFlowM3h: round(qc, 3),
      recoveryPct: round(recovery * 100, 2),
      concentrationFactor: round(1 / (1 - recovery), 3),
      saltRejectionPct: rejection === null ? null : round(rejection * 100, 2),
      saltPassagePct: passage === null ? null : round(passage * 100, 2),
      concentrateTdsMgL: concentrateTds === null ? null : round(concentrateTds, 1),
      differentialPressureBar: dp === null ? null : round(dp, 2),
      transmembranePressureBar: tmp === null ? null : round(tmp, 2),
      averageFluxLmh: flux === null ? null : round(flux, 2),
      saltRemovedKgPerDay: saltRemoved === null ? null : round(saltRemoved, 2),
    },
  };
}

/** Observed rejection from two TDS values — used by the dashboard. */
export function saltRejectionPct(feedTds: number, permeateTds: number): number | null {
  if (!(feedTds > 0) || permeateTds < 0 || permeateTds >= feedTds) return null;
  return round((1 - permeateTds / feedTds) * 100, 2);
}

/* ═══════════════════════════════ chemical dosing ═══════════════════════════════ */

export const DOSE_BASES = ['product', 'active'] as const;
export type DoseBasis = (typeof DOSE_BASES)[number];

export const DOSE_BASIS_LABELS: Record<DoseBasis, string> = {
  product: 'As supplied product',
  active: 'As active ingredient',
};

export const dosingSchema = z.object({
  /** Flow being dosed (normally RO feed), m³/h. */
  flowM3h: positiveNumber('Flow').max(100_000),
  /** Target dose in mg/L (ppm), specified by the engineer / supplier. */
  doseMgL: positiveNumber('Dose').max(10_000),
  doseBasis: z.enum(DOSE_BASES).default('product'),
  /** Active content of the product as supplied, % w/w. */
  productStrengthPct: positiveNumber('Product strength').max(100),
  /** Density of the product as supplied, kg/L. */
  densityKgL: positiveNumber('Density').min(0.5, 'Density looks implausible').max(3, 'Density looks implausible'),
  /** Product share of the day-tank solution, % (100 = dosed neat). */
  solutionStrengthPct: z.coerce.number().positive().max(100).default(100),
  operatingHoursPerDay: z.coerce.number().positive().max(24).default(24),
  /** Optional: stock on hand, kg — enables days-of-stock. */
  stockKg: optionalOf(nonNegative('Stock')),
  /** Optional: product price per kg — enables daily cost. */
  pricePerKg: optionalOf(nonNegative('Price')),
});

export type DosingInput = z.infer<typeof dosingSchema>;

export interface DosingResult {
  /** Active ingredient delivered, g/h (= mg/L × m³/h). */
  activeGramsPerHour: number;
  /** Neat product mass, kg/h. */
  productKgPerHour: number;
  /** Neat product volume, L/h. */
  productLitresPerHour: number;
  /** Dosing-pump setpoint for the (possibly diluted) day-tank solution, L/h. */
  pumpLitresPerHour: number;
  /** Same, mL/min — the unit most metering pumps are set in. */
  pumpMillilitresPerMinute: number;
  productKgPerDay: number;
  productLitresPerDay: number;
  /** Effective product dose after basis conversion, mg/L. */
  productDoseMgL: number;
  daysOfStock: number | null;
  costPerDay: number | null;
}

/**
 * Dosing mass balance.
 *
 *   active g/h      = dose(mg/L) × Q(m³/h)                 (1 mg/L × 1 m³ = 1 g)
 *   product kg/h    = active g/h ÷ 1000 ÷ (strength/100)   if dose is "as active"
 *                   = dose × Q ÷ 1000                      if dose is "as product"
 *   product L/h     = product kg/h ÷ density
 *   pump L/h        = product L/h ÷ (solution%/100)
 */
export function calculateDosing(input: DosingInput): CalcResult<DosingResult> {
  const strength = input.productStrengthPct / 100;
  const solution = (input.solutionStrengthPct ?? 100) / 100;
  if (!(strength > 0 && strength <= 1)) return fail('Product strength must be 0–100 %', 'productStrengthPct');
  if (!(input.densityKgL > 0)) return fail('Density must be greater than zero', 'densityKgL');
  if (!(solution > 0 && solution <= 1)) return fail('Solution strength must be 0–100 %', 'solutionStrengthPct');

  const productDose = input.doseBasis === 'active' ? input.doseMgL / strength : input.doseMgL;
  const productKgH = (productDose * input.flowM3h) / 1000;
  const activeGH = productKgH * 1000 * strength;
  const productLH = productKgH / input.densityKgL;
  const pumpLH = productLH / solution;
  const hours = input.operatingHoursPerDay ?? 24;
  const productKgDay = productKgH * hours;

  return {
    ok: true,
    value: {
      activeGramsPerHour: round(activeGH, 3),
      productKgPerHour: round(productKgH, 4),
      productLitresPerHour: round(productLH, 4),
      pumpLitresPerHour: round(pumpLH, 4),
      pumpMillilitresPerMinute: round((pumpLH * 1000) / 60, 2),
      productKgPerDay: round(productKgDay, 3),
      productLitresPerDay: round(productLH * hours, 3),
      productDoseMgL: round(productDose, 3),
      daysOfStock:
        input.stockKg === undefined || productKgDay === 0 ? null : round(input.stockKg / productKgDay, 1),
      costPerDay: input.pricePerKg === undefined ? null : round(productKgDay * input.pricePerKg, 2),
    },
  };
}

/**
 * API request for dosing: a chemical from master data may supply strength and density,
 * which the caller can still override (e.g. a batch certificate with a different assay).
 */
export const dosingRequestSchema = dosingSchema
  .extend({
    chemicalId: z.uuid().optional(),
    productStrengthPct: optionalOf(positiveNumber('Product strength').max(100)),
    densityKgL: optionalOf(
      positiveNumber('Density').min(0.5, 'Density looks implausible').max(3, 'Density looks implausible')
    ),
  })
  .refine(
    (value) =>
      value.chemicalId !== undefined ||
      (value.productStrengthPct !== undefined && value.densityKgL !== undefined),
    { message: 'Choose a chemical or enter product strength and density', path: ['productStrengthPct'] }
  );

export type DosingRequestInput = z.infer<typeof dosingRequestSchema>;
