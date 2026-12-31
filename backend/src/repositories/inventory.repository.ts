import type {
  ConsumptionSeries,
  InventorySummary,
  InventoryTransaction,
  InventoryTransactionQuery,
  PaginationMeta,
  StockItem,
  StockUnit,
} from '@ro-wise/shared';
import { buildPaginationMeta, toOffset } from '@ro-wise/shared';
import type pg from 'pg';
import { executor, query } from '../config/database.ts';
import {
  toInventoryTransaction,
  toStockItem,
  type InventoryTransactionRow,
  type NewInventoryTransaction,
  type StockItemRow,
} from '../models/chemical.model.ts';

/**
 * Inventory data access. The balance is always derived from the ledger, never stored.
 */

type Executor = Pick<pg.PoolClient, 'query'> | pg.Pool;

const STOCK_SELECT = `
  SELECT pc.plant_id, pc.chemical_id, c.code, c.name, c.category,
         c.product_strength_pct, c.density_kg_l,
         pc.unit, pc.reorder_level,
         COALESCE(SUM(t.quantity), 0)::numeric AS balance,
         MAX(t.occurred_at) FILTER (WHERE t.type = 'receipt')     AS last_receipt_at,
         MAX(t.occurred_at) FILTER (WHERE t.type = 'consumption') AS last_consumption_at,
         COALESCE(-SUM(t.quantity) FILTER (
           WHERE t.type = 'consumption' AND t.occurred_at >= now() - interval '30 days'
         ), 0)::numeric AS consumed_30d
    FROM plant_chemicals pc
    JOIN chemicals c ON c.id = pc.chemical_id
    LEFT JOIN inventory_transactions t
           ON t.plant_id = pc.plant_id AND t.chemical_id = pc.chemical_id
`;

const STOCK_GROUP = `
   GROUP BY pc.plant_id, pc.chemical_id, c.code, c.name, c.category,
            c.product_strength_pct, c.density_kg_l, pc.unit, pc.reorder_level
`;

export async function listStock(plantId: string): Promise<StockItem[]> {
  const result = await query<StockItemRow>(
    `${STOCK_SELECT} WHERE pc.plant_id = $1 ${STOCK_GROUP} ORDER BY c.category, c.name`,
    [plantId]
  );
  return result.rows.map(toStockItem);
}

export async function findStockItem(
  plantId: string,
  chemicalId: string,
  client: Executor = executor()
): Promise<StockItem | null> {
  const result = await client.query<StockItemRow>(
    `${STOCK_SELECT} WHERE pc.plant_id = $1 AND pc.chemical_id = $2 ${STOCK_GROUP}`,
    [plantId, chemicalId]
  );
  return result.rows[0] ? toStockItem(result.rows[0]) : null;
}

export async function summary(plantId: string): Promise<InventorySummary> {
  const items = await listStock(plantId);
  return { items: items.length, belowReorder: items.filter((item) => item.belowReorder).length };
}

export async function addStockItem(
  plantId: string,
  chemicalId: string,
  unit: StockUnit,
  reorderLevel: number
): Promise<void> {
  await query(
    `INSERT INTO plant_chemicals (plant_id, chemical_id, unit, reorder_level) VALUES ($1, $2, $3, $4)`,
    [plantId, chemicalId, unit, reorderLevel]
  );
}

export async function updateReorderLevel(
  plantId: string,
  chemicalId: string,
  reorderLevel: number
): Promise<number> {
  const result = await query(
    'UPDATE plant_chemicals SET reorder_level = $3 WHERE plant_id = $1 AND chemical_id = $2',
    [plantId, chemicalId, reorderLevel]
  );
  return result.rowCount ?? 0;
}

/**
 * Serialises concurrent writes to one stock line so two consumptions cannot both see
 * the same balance and drive it negative.
 */
export async function lockStockItem(client: Executor, plantId: string, chemicalId: string): Promise<boolean> {
  const result = await client.query(
    'SELECT 1 FROM plant_chemicals WHERE plant_id = $1 AND chemical_id = $2 FOR UPDATE',
    [plantId, chemicalId]
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Whether this client-chosen id is already in the ledger, and if so whether it is the same
 * movement. Call it after lockStockItem, so that simultaneous repeats queue up behind the first.
 */
export async function findRepeat(
  client: Executor,
  input: NewInventoryTransaction
): Promise<'same' | 'different' | null> {
  const result = await client.query<{ same: boolean }>(
    `SELECT plant_id = $2 AND chemical_id = $3 AND type = $4 AND quantity = $5::numeric(14, 3)
            AND occurred_at = COALESCE($6::timestamptz, occurred_at)
            AND batch_number IS NOT DISTINCT FROM $7 AND supplier IS NOT DISTINCT FROM $8
            AND unit_cost IS NOT DISTINCT FROM $9::numeric(14, 4)
            AND expiry_date IS NOT DISTINCT FROM $10::date
            AND notes IS NOT DISTINCT FROM $11 AND recorded_by = $12 AS same
       FROM inventory_transactions WHERE id = $1`,
    [
      input.id,
      input.plantId,
      input.chemicalId,
      input.type,
      input.quantity,
      input.occurredAt,
      input.batchNumber,
      input.supplier,
      input.unitCost,
      input.expiryDate,
      input.notes,
      input.recordedBy,
    ]
  );
  const row = result.rows[0];
  if (!row) return null;
  return row.same ? 'same' : 'different';
}

export async function insertTransaction(
  client: Executor,
  input: NewInventoryTransaction
): Promise<{ id: string }> {
  const result = await client.query<{ id: string }>(
    `INSERT INTO inventory_transactions
       (plant_id, chemical_id, type, quantity, occurred_at, batch_number, supplier,
        unit_cost, expiry_date, notes, recorded_by, id)
     VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now()), $6, $7, $8, $9, $10, $11,
             COALESCE($12::uuid, gen_random_uuid()))
     RETURNING id`,
    [
      input.plantId,
      input.chemicalId,
      input.type,
      input.quantity,
      input.occurredAt,
      input.batchNumber,
      input.supplier,
      input.unitCost,
      input.expiryDate,
      input.notes,
      input.recordedBy,
      input.id,
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error('insertTransaction: no row returned');
  return row;
}

const TRANSACTION_SELECT = `
  SELECT t.id, t.plant_id, t.chemical_id, c.code AS chemical_code, c.name AS chemical_name,
         t.type, t.quantity, pc.unit, t.occurred_at, t.batch_number, t.supplier, t.unit_cost,
         to_char(t.expiry_date, 'YYYY-MM-DD') AS expiry_date, t.notes,
         t.recorded_by, u.full_name AS recorded_by_name, t.created_at
    FROM inventory_transactions t
    JOIN chemicals c ON c.id = t.chemical_id
    JOIN plant_chemicals pc ON pc.plant_id = t.plant_id AND pc.chemical_id = t.chemical_id
    JOIN users u ON u.id = t.recorded_by
`;

export async function findTransaction(id: string): Promise<InventoryTransaction | null> {
  const result = await query<InventoryTransactionRow>(`${TRANSACTION_SELECT} WHERE t.id = $1`, [id]);
  return result.rows[0] ? toInventoryTransaction(result.rows[0]) : null;
}

export async function listTransactions(
  plantId: string,
  options: InventoryTransactionQuery
): Promise<{ items: InventoryTransaction[]; meta: PaginationMeta }> {
  const params: unknown[] = [plantId];
  const conditions = ['t.plant_id = $1'];
  if (options.chemicalId) {
    params.push(options.chemicalId);
    conditions.push(`t.chemical_id = $${params.length}`);
  }
  if (options.type) {
    params.push(options.type);
    conditions.push(`t.type = $${params.length}`);
  }
  const where = `WHERE ${conditions.join(' AND ')}`;

  const total = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM inventory_transactions t ${where}`,
    params
  );

  const paged = [...params, options.pageSize, toOffset(options)];
  const rows = await query<InventoryTransactionRow>(
    `${TRANSACTION_SELECT} ${where}
      ORDER BY t.occurred_at DESC, t.created_at DESC
      LIMIT $${paged.length - 1} OFFSET $${paged.length}`,
    paged
  );

  return {
    items: rows.rows.map(toInventoryTransaction),
    meta: buildPaginationMeta(options, total.rows[0]?.count ?? 0),
  };
}

export async function currentBalance(client: Executor, plantId: string, chemicalId: string): Promise<number> {
  const result = await client.query<{ balance: number }>(
    `SELECT COALESCE(SUM(quantity), 0)::numeric AS balance
       FROM inventory_transactions WHERE plant_id = $1 AND chemical_id = $2`,
    [plantId, chemicalId]
  );
  return result.rows[0]?.balance ?? 0;
}

/** Daily consumption per stocked chemical over the last `days` days, zero-filled. */
export async function consumptionSeries(plantId: string, days: number): Promise<ConsumptionSeries> {
  const series = await query<{ chemical_id: string; code: string; name: string; unit: StockUnit }>(
    `SELECT pc.chemical_id, c.code, c.name, pc.unit
       FROM plant_chemicals pc JOIN chemicals c ON c.id = pc.chemical_id
      WHERE pc.plant_id = $1
      ORDER BY c.category, c.name`,
    [plantId]
  );

  const rows = await query<{ day: string; chemical_id: string; used: number }>(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS day, t.chemical_id,
            COALESCE(-SUM(t.quantity), 0)::numeric AS used
       FROM generate_series(current_date - ($2::int - 1), current_date, interval '1 day') AS d(day)
       JOIN inventory_transactions t
         ON t.plant_id = $1 AND t.type = 'consumption'
        AND t.occurred_at >= d.day AND t.occurred_at < d.day + interval '1 day'
      GROUP BY d.day, t.chemical_id`,
    [plantId, days]
  );

  const byDay = new Map<string, Record<string, number>>();
  for (const row of rows.rows) {
    const values = byDay.get(row.day) ?? {};
    values[row.chemical_id] = Math.round(row.used * 100) / 100;
    byDay.set(row.day, values);
  }

  // Calendar days come from the database too, so day keys and the date window share one clock.
  const calendar = await query<{ day: string }>(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS day
       FROM generate_series(current_date - ($1::int - 1), current_date, interval '1 day') AS d(day)
      ORDER BY d.day`,
    [days]
  );
  const points = calendar.rows.map((row) => ({ date: row.day, values: byDay.get(row.day) ?? {} }));

  return {
    days,
    series: series.rows.map((row) => ({ chemicalId: row.chemical_id, code: row.code, name: row.name, unit: row.unit })),
    points,
  };
}
