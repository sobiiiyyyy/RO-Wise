import type {
  ChemicalListQuery,
  CreateChemicalInput,
  PaginationMeta,
  UpdateChemicalInput,
  Chemical,
} from '@ro-wise/shared';
import { buildPaginationMeta, toOffset } from '@ro-wise/shared';
import { query } from '../config/database.ts';
import {
  CHEMICAL_UPDATABLE_COLUMNS,
  toChemical,
  type ChemicalRow,
} from '../models/chemical.model.ts';

/** Chemical master-data access. SQL only, parameterised throughout. */

const CHEMICAL_COLUMNS = `
  id, code, name, category, manufacturer, product_strength_pct, density_kg_l,
  dose_min_mg_l, dose_max_mg_l, hazard_class, notes, is_active, created_at, updated_at
`;

function buildFilter(options: ChemicalListQuery) {
  const params: unknown[] = [];
  const conditions: string[] = [];
  const at = () => `$${params.length}`;

  if (!options.includeInactive) conditions.push('is_active');
  if (options.search) {
    params.push(`%${options.search}%`);
    conditions.push(`(name ILIKE ${at()} OR code ILIKE ${at()} OR manufacturer ILIKE ${at()})`);
  }
  if (options.category) {
    params.push(options.category);
    conditions.push(`category = ${at()}`);
  }

  return { where: conditions.length ? `WHERE ${conditions.join(' AND ')}` : '', params };
}

export async function listChemicals(
  options: ChemicalListQuery
): Promise<{ items: Chemical[]; meta: PaginationMeta }> {
  const filter = buildFilter(options);
  const total = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM chemicals ${filter.where}`,
    filter.params
  );

  const params = [...filter.params, options.pageSize, toOffset(options)];
  const rows = await query<ChemicalRow>(
    `SELECT ${CHEMICAL_COLUMNS} FROM chemicals ${filter.where}
      ORDER BY category, name
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  return {
    items: rows.rows.map(toChemical),
    meta: buildPaginationMeta(options, total.rows[0]?.count ?? 0),
  };
}

export async function findChemicalById(id: string): Promise<Chemical | null> {
  const result = await query<ChemicalRow>(`SELECT ${CHEMICAL_COLUMNS} FROM chemicals WHERE id = $1`, [id]);
  return result.rows[0] ? toChemical(result.rows[0]) : null;
}

export async function codeExists(code: string, excludeId?: string): Promise<boolean> {
  const result = await query(
    'SELECT 1 FROM chemicals WHERE code = $1 AND ($2::uuid IS NULL OR id <> $2::uuid)',
    [code, excludeId ?? null]
  );
  return (result.rowCount ?? 0) > 0;
}

export async function createChemical(input: CreateChemicalInput, createdBy: string): Promise<{ id: string }> {
  const result = await query<{ id: string }>(
    `INSERT INTO chemicals
       (code, name, category, manufacturer, product_strength_pct, density_kg_l,
        dose_min_mg_l, dose_max_mg_l, hazard_class, notes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     RETURNING id`,
    [
      input.code,
      input.name,
      input.category,
      input.manufacturer ?? null,
      input.productStrengthPct,
      input.densityKgL,
      input.doseMinMgL ?? null,
      input.doseMaxMgL ?? null,
      input.hazardClass ?? null,
      input.notes ?? null,
      createdBy,
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error('createChemical: no row returned');
  return row;
}

export async function updateChemical(id: string, input: UpdateChemicalInput): Promise<void> {
  const sets: string[] = [];
  const params: unknown[] = [id];

  for (const [key, column] of Object.entries(CHEMICAL_UPDATABLE_COLUMNS)) {
    if (!(key in input)) continue;
    const value = (input as Record<string, unknown>)[key];
    params.push(value === undefined ? null : value);
    sets.push(`${column} = $${params.length}`);
  }

  if (sets.length === 0) return;
  await query(`UPDATE chemicals SET ${sets.join(', ')} WHERE id = $1`, params);
}
