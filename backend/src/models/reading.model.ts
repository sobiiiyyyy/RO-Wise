import type {
  ReadingItem,
  ReadingSummary,
  SamplePoint,
  WaterQualityParameter,
} from '@ro-wise/shared';

/* ── parameter master ─────────────────────────────────────────────────────── */

export interface ParameterRow {
  id: string;
  code: string;
  name: string;
  category: WaterQualityParameter['category'];
  canonical_unit: string;
  min_allowed: number | null;
  max_allowed: number | null;
  decimals: number;
  display_order: number;
}

export function toParameter(row: ParameterRow): WaterQualityParameter {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    canonicalUnit: row.canonical_unit,
    minAllowed: row.min_allowed,
    maxAllowed: row.max_allowed,
    decimals: row.decimals,
    displayOrder: row.display_order,
  };
}

/* ── reading header ───────────────────────────────────────────────────────── */

export interface ReadingRow {
  id: string;
  plant_id: string;
  plant_code: string;
  plant_name: string;
  sample_point: SamplePoint;
  sampled_at: Date;
  status: ReadingSummary['status'];
  notes: string | null;
  void_reason: string | null;
  recorded_by: string;
  recorded_by_name: string;
  item_count: number;
}

export function toReadingSummary(row: ReadingRow): ReadingSummary {
  return {
    id: row.id,
    plantId: row.plant_id,
    plantCode: row.plant_code,
    plantName: row.plant_name,
    samplePoint: row.sample_point,
    sampledAt: row.sampled_at.toISOString(),
    status: row.status,
    notes: row.notes,
    voidReason: row.void_reason,
    recordedBy: { id: row.recorded_by, fullName: row.recorded_by_name },
    itemCount: row.item_count,
  };
}

/* ── measurements ─────────────────────────────────────────────────────────── */

export interface ReadingItemRow {
  parameter_id: string;
  code: string;
  name: string;
  unit: string;
  value: number;
  min_allowed: number | null;
  max_allowed: number | null;
}

/** A value is "within range" when it sits inside the parameter's plausibility bounds. */
export function isWithinRange(value: number, min: number | null, max: number | null): boolean {
  return (min === null || value >= min) && (max === null || value <= max);
}

export function toReadingItem(row: ReadingItemRow): ReadingItem {
  return {
    parameterId: row.parameter_id,
    code: row.code,
    name: row.name,
    unit: row.unit,
    value: row.value,
    minAllowed: row.min_allowed,
    maxAllowed: row.max_allowed,
    withinRange: isWithinRange(row.value, row.min_allowed, row.max_allowed),
  };
}

/* ── write models ─────────────────────────────────────────────────────────── */

export interface ReadingHeaderInput {
  plantId: string;
  samplePoint: SamplePoint;
  sampledAt: string;
  status: 'draft' | 'final';
  notes: string | null;
  recordedBy: string;
}

export interface ReadingItemInput {
  parameterId: string;
  value: number;
  unit: string;
}
