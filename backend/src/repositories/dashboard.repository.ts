import type {
  DashboardKpis,
  DashboardPlant,
  LatestMeasurement,
  LatestReadingByPoint,
  SamplePoint,
  TrendSeries,
} from '@ro-wise/shared';
import { DASHBOARD_TRENDS } from '@ro-wise/shared';
import { query } from '../config/database.ts';
import type { Scope } from '../models/common.model.ts';
import { isWithinRange } from '../models/reading.model.ts';

/**
 * Dashboard aggregate queries (SQL only; the dashboard service assembles them).
 *
 * Everything runs server-side as a small number of set-based queries. Computing the
 * KPIs in the browser would mean shipping every reading to it, which is both slower
 * and impossible to scope safely.
 */

export async function findPlant(
  scope: Scope,
  plantId: string
): Promise<DashboardPlant | null> {
  const result = await query<{
    id: string;
    code: string;
    name: string;
    design_recovery_pct: number | null;
  }>(
    `SELECT p.id, p.code, p.name, p.design_recovery_pct
       FROM plants p
      WHERE p.id = $1 AND p.deleted_at IS NULL
        AND ($2::boolean OR EXISTS (
              SELECT 1 FROM plant_members pm
               WHERE pm.plant_id = p.id AND pm.user_id = $3
            ))`,
    [plantId, scope.isSuperAdmin, scope.userId]
  );

  const row = result.rows[0];
  return row
    ? {
        id: row.id,
        code: row.code,
        name: row.name,
        designRecoveryPct: row.design_recovery_pct,
      }
    : null;
}

/** First plant in scope, used when the caller has not chosen one yet. */
export async function firstPlantInScope(scope: Scope): Promise<DashboardPlant | null> {
  const result = await query<{
    id: string;
    code: string;
    name: string;
    design_recovery_pct: number | null;
  }>(
    `SELECT p.id, p.code, p.name, p.design_recovery_pct
       FROM plants p
      WHERE p.deleted_at IS NULL
        AND ($1::boolean OR EXISTS (
              SELECT 1 FROM plant_members pm
               WHERE pm.plant_id = p.id AND pm.user_id = $2
            ))
      ORDER BY p.name
      LIMIT 1`,
    [scope.isSuperAdmin, scope.userId]
  );

  const row = result.rows[0];
  return row
    ? { id: row.id, code: row.code, name: row.name, designRecoveryPct: row.design_recovery_pct }
    : null;
}

export async function countPlantsInScope(scope: Scope): Promise<number> {
  const result = await query<{ count: number }>(
    `SELECT count(*)::int AS count
       FROM plants p
      WHERE p.deleted_at IS NULL
        AND ($1::boolean OR EXISTS (
              SELECT 1 FROM plant_members pm
               WHERE pm.plant_id = p.id AND pm.user_id = $2
            ))`,
    [scope.isSuperAdmin, scope.userId]
  );
  return result.rows[0]?.count ?? 0;
}

export async function kpis(
  plantId: string,
  days: number,
  plantsInScope: number
): Promise<DashboardKpis> {
  // One pass over the readings in the window, then one over their measurements.
  const readingsResult = await query<{
    total: number;
    drafts: number;
    voided: number;
  }>(
    `SELECT count(*)::int                                          AS total,
            count(*) FILTER (WHERE status = 'draft')::int          AS drafts,
            count(*) FILTER (WHERE status = 'void')::int           AS voided
       FROM water_quality_readings
      WHERE plant_id = $1
        AND deleted_at IS NULL
        AND sampled_at >= now() - ($2 || ' days')::interval`,
    [plantId, String(days)]
  );

  const measurements = await query<{ out_of_range: number; parameters: number }>(
    `SELECT count(*) FILTER (
              WHERE (pr.min_allowed IS NOT NULL AND i.value < pr.min_allowed)
                 OR (pr.max_allowed IS NOT NULL AND i.value > pr.max_allowed)
            )::int                                AS out_of_range,
            count(DISTINCT i.parameter_id)::int   AS parameters
       FROM water_quality_items i
       JOIN water_quality_readings r ON r.id = i.reading_id
       JOIN water_quality_parameters pr ON pr.id = i.parameter_id
      WHERE r.plant_id = $1
        AND r.deleted_at IS NULL
        AND r.sampled_at >= now() - ($2 || ' days')::interval`,
    [plantId, String(days)]
  );

  const row = readingsResult.rows[0];
  const items = measurements.rows[0];

  return {
    plantsInScope,
    readingsInWindow: row?.total ?? 0,
    drafts: row?.drafts ?? 0,
    voided: row?.voided ?? 0,
    outOfRange: items?.out_of_range ?? 0,
    parametersRecorded: items?.parameters ?? 0,
  };
}

/** The most recent reading at each sample point, with its measurements. */
export async function latestByPoint(plantId: string): Promise<LatestReadingByPoint[]> {
  const headers = await query<ReadingHeader>(
    `SELECT DISTINCT ON (sample_point) id, sample_point, sampled_at, status
       FROM water_quality_readings
      WHERE plant_id = $1 AND deleted_at IS NULL AND status <> 'void'
      ORDER BY sample_point, sampled_at DESC`,
    [plantId]
  );
  return withMeasurements(headers.rows);
}

/**
 * The newest final feed and permeate readings taken within an hour of each other. A
 * newer draft must not hide the last approved pair, or rejection vanishes from the
 * dashboard every time an operator starts a new record.
 */
export async function latestFinalPair(plantId: string): Promise<LatestReadingByPoint[]> {
  const pair = await query<{ feed_id: string; permeate_id: string }>(
    `SELECT f.id AS feed_id, p.id AS permeate_id
       FROM water_quality_readings f
       JOIN water_quality_readings p
         ON p.plant_id = f.plant_id AND p.sample_point = 'permeate' AND p.status = 'final' AND p.deleted_at IS NULL
        AND p.sampled_at BETWEEN f.sampled_at - interval '1 hour' AND f.sampled_at + interval '1 hour'
      WHERE f.plant_id = $1 AND f.sample_point = 'raw_feed' AND f.status = 'final' AND f.deleted_at IS NULL
        AND (SELECT count(*) FROM water_quality_items i JOIN water_quality_parameters pr ON pr.id = i.parameter_id
              WHERE i.reading_id IN (f.id, p.id) AND pr.code = 'TDS') = 2
      ORDER BY f.sampled_at DESC, p.sampled_at DESC
      LIMIT 1`,
    [plantId]
  );
  const row = pair.rows[0];
  if (!row) return [];
  const headers = await query<ReadingHeader>(
    'SELECT id, sample_point, sampled_at, status FROM water_quality_readings WHERE id = ANY($1::uuid[])',
    [[row.feed_id, row.permeate_id]]
  );
  return withMeasurements(headers.rows);
}

interface ReadingHeader {
  id: string;
  sample_point: SamplePoint;
  sampled_at: Date;
  status: LatestReadingByPoint['status'];
}

async function withMeasurements(headers: ReadingHeader[]): Promise<LatestReadingByPoint[]> {
  if (headers.length === 0) return [];

  const ids = headers.map((row) => row.id);
  const measurements = await query<{
    reading_id: string;
    code: string;
    name: string;
    value: number;
    unit: string;
    min_allowed: number | null;
    max_allowed: number | null;
  }>(
    `SELECT i.reading_id, pr.code, pr.name, i.value, i.unit, pr.min_allowed, pr.max_allowed
       FROM water_quality_items i
       JOIN water_quality_parameters pr ON pr.id = i.parameter_id
      WHERE i.reading_id = ANY($1::uuid[])
      ORDER BY pr.display_order`,
    [ids]
  );

  const byReading = new Map<string, LatestMeasurement[]>();
  for (const row of measurements.rows) {
    const list = byReading.get(row.reading_id) ?? [];
    list.push({
      code: row.code,
      name: row.name,
      value: row.value,
      unit: row.unit,
      withinRange: isWithinRange(row.value, row.min_allowed, row.max_allowed),
    });
    byReading.set(row.reading_id, list);
  }

  return headers.map((row) => ({
    samplePoint: row.sample_point,
    sampledAt: row.sampled_at.toISOString(),
    status: row.status,
    measurements: byReading.get(row.id) ?? [],
  }));
}

/** Trend series for the configured parameters, oldest point first. */
export async function trends(plantId: string, days: number): Promise<TrendSeries[]> {
  const codes = [...new Set(DASHBOARD_TRENDS.map((entry) => entry.code))];

  const result = await query<{
    code: string;
    name: string;
    unit: string;
    sample_point: SamplePoint;
    sampled_at: Date;
    value: number;
  }>(
    `SELECT pr.code, pr.name, i.unit, r.sample_point, r.sampled_at, i.value
       FROM water_quality_items i
       JOIN water_quality_parameters pr ON pr.id = i.parameter_id
       JOIN water_quality_readings r ON r.id = i.reading_id
      WHERE r.plant_id = $1
        AND r.deleted_at IS NULL
        AND r.status <> 'void'
        AND r.sampled_at >= now() - ($2 || ' days')::interval
        AND pr.code = ANY($3::text[])
      ORDER BY r.sampled_at`,
    [plantId, String(days), codes]
  );

  const series: TrendSeries[] = [];

  for (const wanted of DASHBOARD_TRENDS) {
    const points = result.rows
      .filter((row) => row.code === wanted.code && row.sample_point === wanted.samplePoint)
      .map((row) => ({ sampledAt: row.sampled_at.toISOString(), value: row.value }));

    if (points.length === 0) continue;

    const meta = result.rows.find((row) => row.code === wanted.code);
    series.push({
      parameter: { code: wanted.code, name: meta?.name ?? wanted.code, unit: meta?.unit ?? '' },
      samplePoint: wanted.samplePoint,
      points,
    });
  }

  return series;
}
