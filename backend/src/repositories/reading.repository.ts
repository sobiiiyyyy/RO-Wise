import type {
  ReadingDetail,
  ReadingListQuery,
  ReadingSummary,
  SamplePoint,
  WaterQualityParameter,
} from '@ro-wise/shared';
import { buildPaginationMeta, toOffset, type PaginationMeta } from '@ro-wise/shared';
import type pg from 'pg';
import { query, withTransaction } from '../config/database.ts';
import type { Scope } from '../models/common.model.ts';
import {
  toParameter,
  toReadingItem,
  toReadingSummary,
  type ParameterRow,
  type ReadingHeaderInput,
  type ReadingItemInput,
  type ReadingItemRow,
  type ReadingRow,
} from '../models/reading.model.ts';

export type { Scope };

/**
 * Water-quality data access.
 *
 * Scope is expressed in SQL for the same reason as plants: a query that *can* return
 * another plant's records is one refactor away from returning them.
 */

export async function listParameters(): Promise<WaterQualityParameter[]> {
  const result = await query<ParameterRow>(
    `SELECT id, code, name, category, canonical_unit, min_allowed, max_allowed, decimals, display_order
       FROM water_quality_parameters
      WHERE is_active
      ORDER BY display_order, code`
  );
  return result.rows.map(toParameter);
}

/* ── readings ─────────────────────────────────────────────────────────────── */

const READING_SELECT = `
  SELECT r.id, r.plant_id, p.code AS plant_code, p.name AS plant_name,
         r.sample_point, r.sampled_at, r.status, r.notes, r.void_reason,
         r.recorded_by, u.full_name AS recorded_by_name,
         (SELECT count(*)::int FROM water_quality_items i WHERE i.reading_id = r.id) AS item_count
    FROM water_quality_readings r
    JOIN plants p ON p.id = r.plant_id
    JOIN users u ON u.id = r.recorded_by
`;

/**
 * Visibility predicate. `offset` positions the placeholders for the query that uses
 * them, because the row query and the count query do not start at the same number.
 */
function buildFilter(scope: Scope, options: ReadingListQuery, offset: number) {
  const params: unknown[] = [];
  const conditions: string[] = ['r.deleted_at IS NULL'];
  const at = () => `$${params.length + offset}`;

  if (!scope.isSuperAdmin) {
    params.push(scope.userId);
    conditions.push(`EXISTS (
      SELECT 1 FROM plant_members pm
       WHERE pm.plant_id = r.plant_id AND pm.user_id = ${at()}
    )`);
  }

  if (options.plantId) {
    params.push(options.plantId);
    conditions.push(`r.plant_id = ${at()}`);
  }
  if (options.samplePoint) {
    params.push(options.samplePoint);
    conditions.push(`r.sample_point = ${at()}`);
  }
  if (options.status) {
    params.push(options.status);
    conditions.push(`r.status = ${at()}`);
  }
  if (options.from) {
    params.push(options.from);
    conditions.push(`r.sampled_at >= ${at()}`);
  }
  if (options.to) {
    params.push(options.to);
    conditions.push(`r.sampled_at <= ${at()}`);
  }

  return { where: `WHERE ${conditions.join(' AND ')}`, params };
}

export async function listReadings(
  scope: Scope,
  options: ReadingListQuery
): Promise<{ items: ReadingSummary[]; meta: PaginationMeta }> {
  // READING_SELECT contains no placeholders (no user join), so both queries number
  // their parameters from 1 — hence offset 0 for each.
  const filter = buildFilter(scope, options, 0);
  const totalResult = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM water_quality_readings r ${filter.where}`,
    filter.params
  );

  const paginated = [...filter.params, options.pageSize, toOffset(options)];

  const rows = await query<ReadingRow>(
    `${READING_SELECT} ${filter.where}
     ORDER BY r.sampled_at DESC
     LIMIT $${paginated.length - 1} OFFSET $${paginated.length}`,
    paginated
  );

  const total = totalResult.rows[0]?.count ?? 0;

  return { items: rows.rows.map(toReadingSummary), meta: buildPaginationMeta(options, total) };
}

export async function findReading(
  scope: Scope,
  readingId: string
): Promise<ReadingDetail | null> {
  const params: unknown[] = [readingId];
  const conditions = ['r.id = $1', 'r.deleted_at IS NULL'];

  if (!scope.isSuperAdmin) {
    params.push(scope.userId);
    conditions.push(`EXISTS (
      SELECT 1 FROM plant_members pm
       WHERE pm.plant_id = r.plant_id AND pm.user_id = $2
    )`);
  }

  const header = await query<ReadingRow>(
    `${READING_SELECT} WHERE ${conditions.join(' AND ')}`,
    params
  );

  const row = header.rows[0];
  if (!row) return null;

  const items = await query<ReadingItemRow>(
    `SELECT i.parameter_id, pr.code, pr.name, i.unit, i.value, pr.min_allowed, pr.max_allowed
       FROM water_quality_items i
       JOIN water_quality_parameters pr ON pr.id = i.parameter_id
      WHERE i.reading_id = $1
      ORDER BY pr.display_order`,
    [readingId]
  );

  return { ...toReadingSummary(row), items: items.rows.map(toReadingItem) };
}

export async function findDuplicate(
  plantId: string,
  samplePoint: SamplePoint,
  sampledAt: string,
  excludeId?: string
): Promise<{ id: string } | null> {
  const result = await query<{ id: string }>(
    `SELECT id FROM water_quality_readings
      WHERE plant_id = $1 AND sample_point = $2 AND sampled_at = $3
        AND status <> 'void' AND deleted_at IS NULL
        AND ($4::uuid IS NULL OR id <> $4::uuid)
      LIMIT 1`,
    [plantId, samplePoint, sampledAt, excludeId ?? null]
  );
  return result.rows[0] ?? null;
}

export async function createReading(
  header: ReadingHeaderInput,
  items: readonly ReadingItemInput[]
): Promise<{ id: string }> {
  return withTransaction(async (client) => {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO water_quality_readings
         (plant_id, sample_point, sampled_at, recorded_by, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [header.plantId, header.samplePoint, header.sampledAt, header.recordedBy, header.status, header.notes]
    );

    const row = inserted.rows[0];
    if (!row) throw new Error('createReading: no id returned');

    await insertItems(client, row.id, items);
    return row;
  });
}

export async function updateReading(
  readingId: string,
  header: { status?: 'final' | undefined; sampledAt?: string | undefined; notes?: string | undefined },
  items: readonly ReadingItemInput[] | undefined
): Promise<void> {
  await withTransaction(async (client) => {
    const sets: string[] = [];
    const params: unknown[] = [readingId];

    if (header.sampledAt !== undefined) {
      params.push(header.sampledAt);
      sets.push(`sampled_at = $${params.length}`);
    }
    if (header.status === 'final') sets.push("status = 'final'");
    if (header.notes !== undefined) {
      params.push(header.notes);
      sets.push(`notes = $${params.length}`);
    }
    if (sets.length > 0) {
      await client.query(`UPDATE water_quality_readings SET ${sets.join(', ')} WHERE id = $1`, params);
    }

    if (items) {
      // Replace rather than diff: a reading's measurements are edited as a set, and a
      // delete+insert keeps the unique (reading, parameter) constraint trivially true.
      await client.query('DELETE FROM water_quality_items WHERE reading_id = $1', [readingId]);
      await insertItems(client, readingId, items);
    }
  });
}

async function insertItems(
  client: pg.PoolClient,
  readingId: string,
  items: readonly ReadingItemInput[]
): Promise<void> {
  await client.query(
    `INSERT INTO water_quality_items (reading_id, parameter_id, value, unit)
     SELECT $1, * FROM unnest($2::uuid[], $3::numeric[], $4::text[])`,
    [readingId, items.map((item) => item.parameterId), items.map((item) => item.value), items.map((item) => item.unit)]
  );
}

export async function voidReading(readingId: string, reason: string): Promise<void> {
  await query(
    `UPDATE water_quality_readings
        SET status = 'void', void_reason = $2
      WHERE id = $1`,
    [readingId, reason]
  );
}

/** Header status only — the service decides whether the transition is allowed. */
export async function findReadingStatus(
  readingId: string
): Promise<{ id: string; status: ReadingSummary['status']; recorded_by: string } | null> {
  const result = await query<{ id: string; status: ReadingSummary['status']; recorded_by: string }>(
    'SELECT id, status, recorded_by FROM water_quality_readings WHERE id = $1 AND deleted_at IS NULL',
    [readingId]
  );
  return result.rows[0] ?? null;
}
