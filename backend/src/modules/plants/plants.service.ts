import {
  hasPermission,
  type AddMemberInput,
  type GlobalRole,
  type Permission,
  type Plant,
  type PlantListQuery,
  type PlantMember,
  type PlantRole,
  type UpdatePlantInput,
} from '@ro-wise/shared';
import type { PaginationMeta } from '@ro-wise/shared';
import { AppError, conflict, forbidden, notFound } from '../../config/errors.ts';
import { withTransaction } from '../../db/pool.ts';
import { writeAudit } from '../../lib/audit.ts';
import * as repository from './plants.repository.ts';

/**
 * Plant management.
 *
 * Authorisation has two independent parts and both are checked here:
 *
 *   • **Permission** — may this user manage plants at all? (role-based)
 *   • **Scope** — is *this* plant one of theirs? (resource-based)
 *
 * Checking only the first is the classic IDOR bug: a plant manager of Plant A could
 * read Plant B by changing the id in the URL. Out-of-scope plants answer 404 rather
 * than 403 so the API does not confirm that an invisible plant exists.
 */

export interface Actor {
  userId: string;
  globalRole: GlobalRole;
  permissions: Permission[];
}

const isSuperAdmin = (actor: Actor) => actor.globalRole === 'super_admin';

function requirePermission(actor: Actor, permission: Permission): void {
  if (!hasPermission(actor.permissions, permission)) {
    throw forbidden(`This action requires: ${permission}`);
  }
}

/** Resolves the plant and enforces scope. Returns 404 for anything out of reach. */
async function requirePlant(actor: Actor, plantId: string): Promise<Plant> {
  const plant = await repository.findPlantById(
    { isSuperAdmin: isSuperAdmin(actor), userId: actor.userId },
    plantId
  );

  if (!plant) throw notFound('Plant not found');
  return plant;
}

export async function listPlants(
  actor: Actor,
  options: PlantListQuery
): Promise<{ items: Plant[]; meta: PaginationMeta }> {
  return repository.listPlants({ isSuperAdmin: isSuperAdmin(actor), userId: actor.userId }, options);
}

export async function getPlant(actor: Actor, plantId: string): Promise<Plant> {
  return requirePlant(actor, plantId);
}

export async function createPlant(
  actor: Actor,
  input: UpdatePlantInput & { code: string; name: string }
): Promise<Plant> {
  requirePermission(actor, 'plant:create');

  const duplicate = await repository.listPlants(
    { isSuperAdmin: true, userId: actor.userId },
    { page: 1, pageSize: 1, search: input.code }
  );

  if (duplicate.items.some((plant) => plant.code.toLowerCase() === input.code.toLowerCase())) {
    throw conflict(`A plant with code ${input.code} already exists`);
  }

  const created = await repository.createPlant(input, actor.userId);

  // The creator keeps access to the plant they just made.
  await repository.addMember(created.id, { userId: actor.userId, role: 'plant_manager' });

  await writeAudit({
    userId: actor.userId,
    action: 'plant.created',
    entityType: 'plant',
    entityId: created.id,
    plantId: created.id,
    metadata: { code: input.code, name: input.name },
  });

  const plant = await repository.findPlantById(
    { isSuperAdmin: true, userId: actor.userId },
    created.id
  );
  if (!plant) throw new AppError({ status: 500, code: 'INTERNAL_ERROR', message: 'Plant vanished' });
  return plant;
}

export async function updatePlant(
  actor: Actor,
  plantId: string,
  input: UpdatePlantInput
): Promise<Plant> {
  requirePermission(actor, 'plant:update');
  await requirePlant(actor, plantId);

  // A plant's own manager may change its configuration; only a super admin may
  // archive it or change its lifecycle status.
  if (input.status !== undefined && !isSuperAdmin(actor)) {
    throw forbidden('Only a super administrator may change a plant status');
  }

  await repository.updatePlant(plantId, input);
  await writeAudit({
    userId: actor.userId,
    action: 'plant.updated',
    entityType: 'plant',
    entityId: plantId,
    plantId,
    metadata: { fields: Object.keys(input) },
  });

  return requirePlant(actor, plantId);
}

export async function archivePlant(actor: Actor, plantId: string): Promise<void> {
  requirePermission(actor, 'plant:archive');
  await requirePlant(actor, plantId);

  await repository.archivePlant(plantId);
  await writeAudit({
    userId: actor.userId,
    action: 'plant.archived',
    entityType: 'plant',
    entityId: plantId,
    plantId,
  });
}

/* ── membership ───────────────────────────────────────────────────────────── */

export async function listMembers(actor: Actor, plantId: string): Promise<PlantMember[]> {
  await requirePlant(actor, plantId);
  return repository.listMembers(plantId);
}

export async function addMember(
  actor: Actor,
  plantId: string,
  input: AddMemberInput
): Promise<PlantMember[]> {
  requirePermission(actor, 'plant:members:manage');
  await requirePlant(actor, plantId);

  const user = await repository.findUserById(input.userId);
  if (!user) throw notFound('User not found');

  await withTransaction(async (client) => {
    // Duplicate membership: the unique constraint raises 23505, mapped to 409 by the
    // error handler — a clear message is better than a constraint name.
    const existing = await client.query(
      'SELECT 1 FROM plant_members WHERE plant_id = $1 AND user_id = $2',
      [plantId, input.userId]
    );
    if ((existing.rowCount ?? 0) > 0) {
      throw conflict('That user is already a member of this plant');
    }

    await client.query(
      'INSERT INTO plant_members (plant_id, user_id, role) VALUES ($1, $2, $3)',
      [plantId, input.userId, input.role]
    );
  });

  await writeAudit({
    userId: actor.userId,
    action: 'plant.member_added',
    entityType: 'plant',
    entityId: plantId,
    plantId,
    metadata: { memberId: input.userId, role: input.role },
  });

  return repository.listMembers(plantId);
}

export async function updateMemberRole(
  actor: Actor,
  plantId: string,
  memberId: string,
  role: PlantRole
): Promise<PlantMember[]> {
  requirePermission(actor, 'plant:members:manage');
  await requirePlant(actor, plantId);

  await withTransaction(async (client) => {
    const current = await client.query<{ role: PlantRole }>(
      'SELECT role FROM plant_members WHERE plant_id = $1 AND user_id = $2',
      [plantId, memberId]
    );

    if (!current.rows[0]) throw notFound('That user is not a member of this plant');

    // Demoting the only manager would leave a plant nobody can administer.
    if (current.rows[0].role === 'plant_manager' && role !== 'plant_manager') {
      const managers = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM plant_members
          WHERE plant_id = $1 AND role = 'plant_manager'`,
        [plantId]
      );
      if ((managers.rows[0]?.count ?? 0) <= 1) {
        throw conflict('A plant must keep at least one plant manager');
      }
    }

    await client.query('UPDATE plant_members SET role = $3 WHERE plant_id = $1 AND user_id = $2', [
      plantId,
      memberId,
      role,
    ]);
  });

  await writeAudit({
    userId: actor.userId,
    action: 'plant.member_role_changed',
    entityType: 'plant',
    entityId: plantId,
    plantId,
    metadata: { memberId, role },
  });

  return repository.listMembers(plantId);
}

export async function removeMember(
  actor: Actor,
  plantId: string,
  memberId: string
): Promise<PlantMember[]> {
  requirePermission(actor, 'plant:members:manage');
  await requirePlant(actor, plantId);

  await withTransaction(async (client) => {
    const current = await client.query<{ role: PlantRole }>(
      'SELECT role FROM plant_members WHERE plant_id = $1 AND user_id = $2',
      [plantId, memberId]
    );

    if (!current.rows[0]) throw notFound('That user is not a member of this plant');

    if (current.rows[0].role === 'plant_manager') {
      const managers = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM plant_members
          WHERE plant_id = $1 AND role = 'plant_manager'`,
        [plantId]
      );
      if ((managers.rows[0]?.count ?? 0) <= 1) {
        throw conflict('A plant must keep at least one plant manager');
      }
    }

    await client.query('DELETE FROM plant_members WHERE plant_id = $1 AND user_id = $2', [
      plantId,
      memberId,
    ]);
  });

  await writeAudit({
    userId: actor.userId,
    action: 'plant.member_removed',
    entityType: 'plant',
    entityId: plantId,
    plantId,
    metadata: { memberId },
  });

  return repository.listMembers(plantId);
}
