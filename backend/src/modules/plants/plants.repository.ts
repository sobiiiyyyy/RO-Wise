import type {
  AddMemberInput,
  Plant,
  PlantListQuery,
  PlantMember,
  PlantRole,
  UpdatePlantInput,
} from '@ro-wise/shared';
import { buildPaginationMeta, toOffset, type PaginationMeta } from '@ro-wise/shared';
import { pool, query } from '../../db/pool.ts';

/**
 * Plant data access.
 *
 * The scope filter lives in SQL, not in the service: a caller that can only see two
 * plants must never run a query that returns rows they cannot see, even for a
 * moment. `visibleTo` encodes that.
 */

interface PlantRow {
  id: string;
  code: string;
  name: string;
  location: string | null;
  feed_source: Plant['feedSource'];
  design_capacity_m3h: number | null;
  design_recovery_pct: number | null;
  design_pressure_bar: number | null;
  design_temperature_c: number | null;
  stages: number | null;
  vessels_total: number | null;
  membranes_per_vessel: number | null;
  membrane_model: string | null;
  status: Plant['status'];
  notes: string | null;
  created_at: Date;
  updated_at: Date;
  my_role: PlantRole | null;
  member_count: number;
}

function toPlant(row: PlantRow): Plant {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    location: row.location,
    feedSource: row.feed_source,
    designCapacityM3h: row.design_capacity_m3h,
    designRecoveryPct: row.design_recovery_pct,
    designPressureBar: row.design_pressure_bar,
    designTemperatureC: row.design_temperature_c,
    stages: row.stages,
    vesselsTotal: row.vessels_total,
    membranesPerVessel: row.membranes_per_vessel,
    membraneModel: row.membrane_model,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    myRole: row.my_role,
    memberCount: row.member_count,
  };
}

const SELECT_PLANT = `
  SELECT p.*,
         pm.role AS my_role,
         (SELECT count(*)::int FROM plant_members m WHERE m.plant_id = p.id) AS member_count
    FROM plants p
    LEFT JOIN plant_members pm ON pm.plant_id = p.id AND pm.user_id = $1
`;

export interface Scope {
  /** super_admin sees everything. */
  isSuperAdmin: boolean;
  userId: string;
}

/**
 * Builds the visibility predicate.
 *
 * `offset` exists because the two queries in `listPlants` number their placeholders
 * differently: the row query reserves $1 for the membership join, the count query
 * has no join and starts at $1. Hard-coding positions is what produced a
 * "bind message supplies 1 parameters" error on the first attempt.
 */
function buildFilter(scope: Scope, options: PlantListQuery, offset: number) {
  const params: unknown[] = [];
  const conditions: string[] = ['p.deleted_at IS NULL'];
  const at = () => `$${params.length + offset}`;

  if (!scope.isSuperAdmin) {
    // Membership is the only route to a plant for a normal user.
    params.push(scope.userId);
    conditions.push(`EXISTS (
      SELECT 1 FROM plant_members vis
       WHERE vis.plant_id = p.id AND vis.user_id = ${at()}
    )`);
  }

  if (options.search) {
    params.push(`%${options.search}%`);
    conditions.push(`(p.name ILIKE ${at()} OR p.code ILIKE ${at()})`);
  }

  if (options.status) {
    params.push(options.status);
    conditions.push(`p.status = ${at()}`);
  }

  return { where: `WHERE ${conditions.join(' AND ')}`, params };
}

export async function listPlants(
  scope: Scope,
  options: PlantListQuery
): Promise<{ items: Plant[]; meta: PaginationMeta }> {
  const filter = buildFilter(scope, options, 0);
  const totalResult = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM plants p ${filter.where}`,
    filter.params
  );

  // The row query needs one extra leading parameter for the membership join.
  const rowFilter = buildFilter(scope, options, 1);
  const paginated = [scope.userId, ...rowFilter.params, options.pageSize, toOffset(options)];

  const rows = await query<PlantRow>(
    `${SELECT_PLANT} ${rowFilter.where}
     ORDER BY p.name
     LIMIT $${paginated.length - 1} OFFSET $${paginated.length}`,
    paginated
  );

  const total = totalResult.rows[0]?.count ?? 0;

  return {
    items: rows.rows.map(toPlant),
    meta: buildPaginationMeta(options, total),
  };
}

export async function findPlantById(scope: Scope, plantId: string): Promise<Plant | null> {
  const params: unknown[] = [scope.userId, plantId];
  const conditions = ['p.id = $2', 'p.deleted_at IS NULL'];

  if (!scope.isSuperAdmin) {
    // Without this the endpoint would happily return any plant by id — the IDOR hole
    // that the cross-plant tests exist to catch.
    conditions.push(`EXISTS (
      SELECT 1 FROM plant_members vis
       WHERE vis.plant_id = p.id AND vis.user_id = $1
    )`);
  }

  const result = await query<PlantRow>(
    `${SELECT_PLANT} WHERE ${conditions.join(' AND ')}`,
    params
  );
  return result.rows[0] ? toPlant(result.rows[0]) : null;
}

/** Raw membership lookup used for the authorisation decision, before any plant is loaded. */
export async function findMembership(
  userId: string,
  plantId: string
): Promise<{ role: PlantRole } | null> {
  const result = await query<{ role: PlantRole }>(
    'SELECT role FROM plant_members WHERE user_id = $1 AND plant_id = $2',
    [userId, plantId]
  );
  return result.rows[0] ?? null;
}

export async function createPlant(
  input: UpdatePlantInput & { code: string; name: string },
  createdBy: string
): Promise<{ id: string }> {
  const result = await query<{ id: string }>(
    `INSERT INTO plants (
       code, name, location, feed_source, design_capacity_m3h, design_recovery_pct,
       design_pressure_bar, design_temperature_c, stages, vessels_total,
       membranes_per_vessel, membrane_model, notes, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING id`,
    [
      input.code,
      input.name,
      input.location ?? null,
      input.feedSource ?? 'groundwater',
      input.designCapacityM3h ?? null,
      input.designRecoveryPct ?? null,
      input.designPressureBar ?? null,
      input.designTemperatureC ?? null,
      input.stages ?? null,
      input.vesselsTotal ?? null,
      input.membranesPerVessel ?? null,
      input.membraneModel ?? null,
      input.notes ?? null,
      createdBy,
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error('createPlant: no row returned');
  return row;
}

/** Partial update built from whichever fields the caller actually supplied. */
export async function updatePlant(plantId: string, input: UpdatePlantInput): Promise<void> {
  const columns: Record<string, string> = {
    code: 'code',
    name: 'name',
    location: 'location',
    feedSource: 'feed_source',
    designCapacityM3h: 'design_capacity_m3h',
    designRecoveryPct: 'design_recovery_pct',
    designPressureBar: 'design_pressure_bar',
    designTemperatureC: 'design_temperature_c',
    stages: 'stages',
    vesselsTotal: 'vessels_total',
    membranesPerVessel: 'membranes_per_vessel',
    membraneModel: 'membrane_model',
    notes: 'notes',
    status: 'status',
  };

  const sets: string[] = [];
  const params: unknown[] = [plantId];

  for (const [key, column] of Object.entries(columns)) {
    if (!(key in input)) continue;
    const value = (input as Record<string, unknown>)[key];
    params.push(value === undefined ? null : value);
    sets.push(`${column} = $${params.length}`);
  }

  if (sets.length === 0) return;
  await query(`UPDATE plants SET ${sets.join(', ')} WHERE id = $1`, params);
}

/** Soft delete: operational history must keep pointing at a plant that still exists. */
export async function archivePlant(plantId: string): Promise<void> {
  await query(
    `UPDATE plants SET status = 'archived', deleted_at = now() WHERE id = $1`,
    [plantId]
  );
}

/* ── membership ───────────────────────────────────────────────────────────── */

export async function listMembers(plantId: string): Promise<PlantMember[]> {
  const result = await query<{
    user_id: string;
    email: string;
    full_name: string;
    role: PlantRole;
    created_at: Date;
  }>(
    `SELECT pm.user_id, u.email, u.full_name, pm.role, pm.created_at
       FROM plant_members pm
       JOIN users u ON u.id = pm.user_id
      WHERE pm.plant_id = $1 AND u.deleted_at IS NULL
      ORDER BY pm.role, u.full_name`,
    [plantId]
  );

  return result.rows.map((row) => ({
    userId: row.user_id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    addedAt: row.created_at.toISOString(),
  }));
}

export async function addMember(plantId: string, input: AddMemberInput): Promise<void> {
  await query(
    `INSERT INTO plant_members (plant_id, user_id, role) VALUES ($1, $2, $3)`,
    [plantId, input.userId, input.role]
  );
}

export async function updateMemberRole(
  plantId: string,
  userId: string,
  role: PlantRole
): Promise<number> {
  const result = await query(
    'UPDATE plant_members SET role = $3 WHERE plant_id = $1 AND user_id = $2',
    [plantId, userId, role]
  );
  return result.rowCount ?? 0;
}

export async function removeMember(plantId: string, userId: string): Promise<number> {
  const result = await query(
    'DELETE FROM plant_members WHERE plant_id = $1 AND user_id = $2',
    [plantId, userId]
  );
  return result.rowCount ?? 0;
}

/** Guards the "last manager" rule; counted inside the same transaction as the change. */
export async function countManagers(plantId: string, client = pool): Promise<number> {
  const result = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM plant_members
      WHERE plant_id = $1 AND role = 'plant_manager'`,
    [plantId]
  );
  return result.rows[0]?.count ?? 0;
}

export async function findUserById(userId: string): Promise<{ id: string; email: string } | null> {
  const result = await query<{ id: string; email: string }>(
    'SELECT id, email FROM users WHERE id = $1 AND deleted_at IS NULL AND status = $2',
    [userId, 'active']
  );
  return result.rows[0] ?? null;
}
