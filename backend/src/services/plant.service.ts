import { permissionsFor, type Permission } from '@ro-wise/shared';
import type {
  AddMemberInput,
  PaginationMeta,
  Plant,
  PlantListQuery,
  PlantMember,
  PlantRole,
  UpdatePlantInput,
} from '@ro-wise/shared';
import { withTransaction } from '../config/database.ts';
import { isSuperAdmin, scopeOf, type Actor } from '../models/common.model.ts';
import * as plantRepository from '../repositories/plant.repository.ts';
import { assertPermission } from '../utils/authorization.ts';
import { AppError, conflict, forbidden, notFound } from '../utils/errors.ts';
import { writeAudit } from './audit.service.ts';

/**
 * Plant management — business rules only. All SQL lives in the plant repository.
 *
 * Authorisation has two independent parts and both are checked here:
 *
 *   • **Permission** — may this user manage plants at all? (role-based)
 *   • **Scope** — is *this* plant one of theirs? (resource-based)
 *
 * Checking only the first is the classic IDOR bug. Out-of-scope plants answer 404
 * rather than 403 so the API does not confirm that an invisible plant exists.
 */

export type CreatePlantInput = UpdatePlantInput & { code: string; name: string };

/** Resolves the plant and enforces scope. Returns 404 for anything out of reach. */
export async function requirePlant(actor: Actor, plantId: string, permission?: Permission): Promise<Plant> {
  const plant = await plantRepository.findPlantById(scopeOf(actor), plantId);
  if (!plant) throw notFound('Plant not found');
  if (permission && !permissionsFor(actor.globalRole, plant.myRole ? [plant.myRole] : []).includes(permission)) {
    throw forbidden('Your role at this plant does not permit this action');
  }
  return plant;
}

export async function listPlants(
  actor: Actor,
  options: PlantListQuery
): Promise<{ items: Plant[]; meta: PaginationMeta }> {
  return plantRepository.listPlants(scopeOf(actor), options);
}

export async function getPlant(actor: Actor, plantId: string): Promise<Plant> {
  return requirePlant(actor, plantId);
}

export async function createPlant(actor: Actor, input: CreatePlantInput): Promise<Plant> {
  return withTransaction(async () => {
    assertPermission(actor, 'plant:create');

    if (await plantRepository.codeExists(input.code)) {
      throw conflict(`A plant with code ${input.code} already exists`);
    }

    const created = await plantRepository.createPlant(input, actor.userId);

    // The creator keeps access to the plant they just made.
    await plantRepository.addMember(created.id, { userId: actor.userId, role: 'plant_manager' });

    await writeAudit({
      userId: actor.userId,
      action: 'plant.created',
      entityType: 'plant',
      entityId: created.id,
      plantId: created.id,
      metadata: { code: input.code, name: input.name },
    });

    const plant = await plantRepository.findPlantById(
      { isSuperAdmin: true, userId: actor.userId },
      created.id
    );
    if (!plant) throw new AppError({ status: 500, code: 'INTERNAL_ERROR', message: 'Plant vanished' });
    return plant;
  });
}

export async function updatePlant(
  actor: Actor,
  plantId: string,
  input: UpdatePlantInput
): Promise<Plant> {
  return withTransaction(async () => {
    await requirePlant(actor, plantId, 'plant:update');

    // A plant's own manager may change its configuration; only a super admin may
    // change its lifecycle status.
    if (input.status !== undefined && !isSuperAdmin(actor)) {
      throw forbidden('Only a super administrator may change a plant status');
    }

    await plantRepository.updatePlant(plantId, input);
    await writeAudit({
      userId: actor.userId,
      action: 'plant.updated',
      entityType: 'plant',
      entityId: plantId,
      plantId,
      metadata: { fields: Object.keys(input) },
    });

    return requirePlant(actor, plantId);
  });
}

export async function archivePlant(actor: Actor, plantId: string): Promise<void> {
  return withTransaction(async () => {
    await requirePlant(actor, plantId, 'plant:archive');

    await plantRepository.archivePlant(plantId);
    await writeAudit({
      userId: actor.userId,
      action: 'plant.archived',
      entityType: 'plant',
      entityId: plantId,
      plantId,
    });
  });
}

/* ── membership ───────────────────────────────────────────────────────────── */

export async function listMembers(actor: Actor, plantId: string): Promise<PlantMember[]> {
  await requirePlant(actor, plantId);
  return plantRepository.listMembers(plantId);
}

export async function addMember(
  actor: Actor,
  plantId: string,
  input: AddMemberInput
): Promise<PlantMember[]> {
  return withTransaction(async () => {
    await requirePlant(actor, plantId, 'plant:members:manage');

    const user = await plantRepository.findActiveUserById(input.userId);
    if (!user) throw notFound('User not found');

    await withTransaction(async (client) => {
      if (await plantRepository.findMembership(plantId, input.userId, client)) {
        throw conflict('That user is already a member of this plant');
      }
      await plantRepository.addMember(plantId, input, client);
    });

    await writeAudit({
      userId: actor.userId,
      action: 'plant.member_added',
      entityType: 'plant',
      entityId: plantId,
      plantId,
      metadata: { memberId: input.userId, role: input.role },
    });

    return plantRepository.listMembers(plantId);
  });
}

export async function updateMemberRole(
  actor: Actor,
  plantId: string,
  memberId: string,
  role: PlantRole
): Promise<PlantMember[]> {
  return withTransaction(async () => {
    await requirePlant(actor, plantId, 'plant:members:manage');

    await withTransaction(async (client) => {
      await client.query('SELECT id FROM plants WHERE id = $1 FOR UPDATE', [plantId]);
      const current = await plantRepository.findMembership(plantId, memberId, client);
      if (!current) throw notFound('That user is not a member of this plant');

      // Demoting the only manager would leave a plant nobody can administer.
      if (current.role === 'plant_manager' && role !== 'plant_manager') {
        if ((await plantRepository.countManagers(plantId, client)) <= 1) {
          throw conflict('A plant must keep at least one plant manager');
        }
      }

      await plantRepository.updateMemberRole(plantId, memberId, role, client);
    });

    await writeAudit({
      userId: actor.userId,
      action: 'plant.member_role_changed',
      entityType: 'plant',
      entityId: plantId,
      plantId,
      metadata: { memberId, role },
    });

    return plantRepository.listMembers(plantId);
  });
}

export async function removeMember(
  actor: Actor,
  plantId: string,
  memberId: string
): Promise<PlantMember[]> {
  return withTransaction(async () => {
    await requirePlant(actor, plantId, 'plant:members:manage');

    await withTransaction(async (client) => {
      await client.query('SELECT id FROM plants WHERE id = $1 FOR UPDATE', [plantId]);
      const current = await plantRepository.findMembership(plantId, memberId, client);
      if (!current) throw notFound('That user is not a member of this plant');

      if (current.role === 'plant_manager') {
        if ((await plantRepository.countManagers(plantId, client)) <= 1) {
          throw conflict('A plant must keep at least one plant manager');
        }
      }

      await plantRepository.removeMember(plantId, memberId, client);
    });

    await writeAudit({
      userId: actor.userId,
      action: 'plant.member_removed',
      entityType: 'plant',
      entityId: plantId,
      plantId,
      metadata: { memberId },
    });

    return plantRepository.listMembers(plantId);
  });
}
