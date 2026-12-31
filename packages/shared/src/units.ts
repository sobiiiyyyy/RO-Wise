/**
 * Unit conversion registry.
 *
 * Every unit is defined by how it maps onto its category's base unit:
 *
 *     base = value x factor + offset
 *     value = (base - offset) / factor
 *
 * The `offset` exists for temperature, the one quantity in RO work whose zero point
 * is arbitrary. Everything else is a pure ratio, which is why one model covers flow,
 * pressure, conductivity and concentration without special cases.
 *
 * Factors are written as exact expressions where possible (e.g. 1 / 3600) so the
 * intent is visible and the value is not a truncated decimal.
 */

export interface UnitDefinition {
  /** Symbol used on the wire and in the UI. */
  unit: string;
  label: string;
  /** Multiplier onto the category's base unit. */
  factor: number;
  /** Added after scaling; only temperature uses this. */
  offset?: number;
}

export interface UnitCategory {
  key: string;
  label: string;
  baseUnit: string;
  units: UnitDefinition[];
}

const PSI_IN_PASCALS = 6894.757293168; // exact by definition: 1 psi = 6894.757293168 Pa
const US_GALLON_IN_M3 = 0.003785411784; // exact by definition

export const UNIT_CATEGORIES: UnitCategory[] = [
  {
    key: 'pressure',
    label: 'Pressure',
    baseUnit: 'Pa',
    units: [
      { unit: 'Pa', label: 'pascal', factor: 1 },
      { unit: 'kPa', label: 'kilopascal', factor: 1_000 },
      { unit: 'MPa', label: 'megapascal', factor: 1_000_000 },
      { unit: 'bar', label: 'bar', factor: 100_000 },
      { unit: 'psi', label: 'pound per square inch', factor: PSI_IN_PASCALS },
      // kgf/cm² is still common on Middle-East and South-Asian plant gauges.
      { unit: 'kgf/cm2', label: 'kilogram-force per square centimetre', factor: 98_066.5 },
    ],
  },
  {
    key: 'flow',
    label: 'Flow rate',
    baseUnit: 'm3/s',
    units: [
      // The base unit must itself be a member, or "base unit" is a fiction the
      // conversion code silently depends on.
      { unit: 'm3/s', label: 'cubic metre per second', factor: 1 },
      { unit: 'm3/h', label: 'cubic metre per hour', factor: 1 / 3600 },
      { unit: 'm3/d', label: 'cubic metre per day', factor: 1 / 86_400 },
      { unit: 'L/h', label: 'litre per hour', factor: 1 / 3_600_000 },
      { unit: 'L/min', label: 'litre per minute', factor: 1 / 60_000 },
      { unit: 'L/s', label: 'litre per second', factor: 1 / 1000 },
      { unit: 'gpm', label: 'US gallon per minute', factor: US_GALLON_IN_M3 / 60 },
      { unit: 'gpd', label: 'US gallon per day', factor: US_GALLON_IN_M3 / 86_400 },
    ],
  },
  {
    key: 'concentration',
    label: 'Concentration',
    baseUnit: 'mg/L',
    units: [
      // In water treatment 1 mg/L = 1 ppm by definition of the dilute-solution
      // approximation the industry uses; the two are treated as identical here.
      { unit: 'mg/L', label: 'milligram per litre', factor: 1 },
      { unit: 'ppm', label: 'parts per million', factor: 1 },
      { unit: 'ug/L', label: 'microgram per litre', factor: 0.001 },
      { unit: 'g/m3', label: 'gram per cubic metre', factor: 1 },
      { unit: 'mg/m3', label: 'milligram per cubic metre', factor: 0.001 },
      { unit: 'g/L', label: 'gram per litre', factor: 1000 },
    ],
  },
  {
    key: 'conductivity',
    label: 'Conductivity',
    baseUnit: 'S/m',
    units: [
      { unit: 'uS/cm', label: 'microsiemens per centimetre', factor: 0.0001 },
      { unit: 'mS/cm', label: 'millisiemens per centimetre', factor: 0.1 },
      { unit: 'uS/m', label: 'microsiemens per metre', factor: 0.000001 },
      { unit: 'mS/m', label: 'millisiemens per metre', factor: 0.001 },
      { unit: 'S/m', label: 'siemens per metre', factor: 1 },
    ],
  },
  {
    key: 'temperature',
    label: 'Temperature',
    baseUnit: 'K',
    units: [
      { unit: 'degC', label: 'degree Celsius', factor: 1, offset: 273.15 },
      // K = (F + 459.67) x 5/9  =>  factor 5/9, offset 459.67 x 5/9
      { unit: 'degF', label: 'degree Fahrenheit', factor: 5 / 9, offset: (459.67 * 5) / 9 },
      { unit: 'K', label: 'kelvin', factor: 1 },
    ],
  },
  {
    key: 'volume',
    label: 'Volume',
    baseUnit: 'm3',
    units: [
      { unit: 'm3', label: 'cubic metre', factor: 1 },
      { unit: 'L', label: 'litre', factor: 0.001 },
      { unit: 'mL', label: 'millilitre', factor: 0.000001 },
      { unit: 'US gal', label: 'US gallon', factor: US_GALLON_IN_M3 },
      { unit: 'imp gal', label: 'imperial gallon', factor: 0.00454609 },
    ],
  },
  {
    key: 'mass',
    label: 'Mass',
    baseUnit: 'kg',
    units: [
      { unit: 'kg', label: 'kilogram', factor: 1 },
      { unit: 'g', label: 'gram', factor: 0.001 },
      { unit: 'mg', label: 'milligram', factor: 0.000001 },
      { unit: 'lb', label: 'pound', factor: 0.45359237 },
    ],
  },
];

const UNIT_INDEX = new Map<string, { category: UnitCategory; definition: UnitDefinition }>();

for (const category of UNIT_CATEGORIES) {
  for (const definition of category.units) {
    if (UNIT_INDEX.has(definition.unit)) {
      // A duplicate symbol would make conversion ambiguous; fail loudly at import.
      throw new Error(`Duplicate unit symbol in the registry: ${definition.unit}`);
    }
    UNIT_INDEX.set(definition.unit, { category, definition });
  }
}

export function findUnit(unit: string) {
  return UNIT_INDEX.get(unit) ?? null;
}

export function findCategory(key: string): UnitCategory | null {
  return UNIT_CATEGORIES.find((category) => category.key === key) ?? null;
}

export type ConversionFailure =
  | { ok: false; reason: 'UNKNOWN_UNIT'; unit: string }
  | { ok: false; reason: 'CATEGORY_MISMATCH'; from: string; to: string };

export type ConversionResult =
  | { ok: true; value: number; result: number; from: string; to: string; category: string }
  | ConversionFailure;

/**
 * Converts a value between two units of the same category.
 *
 * Returns a result object rather than throwing so the API can turn a failure into a
 * 422 with a useful message, and so callers cannot accidentally ignore it.
 */
export function convert(value: number, from: string, to: string): ConversionResult {
  const source = findUnit(from);
  if (!source) return { ok: false, reason: 'UNKNOWN_UNIT', unit: from };

  const target = findUnit(to);
  if (!target) return { ok: false, reason: 'UNKNOWN_UNIT', unit: to };

  if (source.category.key !== target.category.key) {
    return { ok: false, reason: 'CATEGORY_MISMATCH', from, to };
  }

  const base = value * source.definition.factor + (source.definition.offset ?? 0);
  const result = (base - (target.definition.offset ?? 0)) / target.definition.factor;

  return {
    ok: true,
    value,
    result: Number(result.toFixed(10)),
    from,
    to,
    category: source.category.key,
  };
}

/** How a unit is written for people: the registry keys stay plain ASCII. */
export function unitLabel(unit: string): string {
  return unit
    .replace(/^deg(?=[CF]$)/, '°')
    .replace(/^u(?=S\/)/, 'µ')
    .replace(/(?<=m)[23](?=$|\/)/g, (digit) => (digit === '2' ? '²' : '³'));
}
