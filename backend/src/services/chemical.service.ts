import { withTransaction } from '../config/database.ts';
import type {
  Chemical,
  ChemicalListQuery,
  CreateChemicalInput,
  PaginationMeta,
  UpdateChemicalInput,
} from '@ro-wise/shared';
import type { Actor } from '../models/common.model.ts';
import * as chemicalRepository from '../repositories/chemical.repository.ts';
import { assertPermission } from '../utils/authorization.ts';
import { AppError, conflict, notFound } from '../utils/errors.ts';
import { writeAudit } from './audit.service.ts';

/**
 * Chemical master data. Global (not plant-scoped): an antiscalant is the same product
 * whichever plant doses it. Engineers and plant managers maintain it; every plant
 * role may read it.
 */

export async function listChemicals(
  actor: Actor,
  options: ChemicalListQuery
): Promise<{ items: Chemical[]; meta: PaginationMeta }> {
  assertPermission(actor, 'chemical:read');
  return chemicalRepository.listChemicals(options);
}

export async function getChemical(actor: Actor, id: string): Promise<Chemical> {
  assertPermission(actor, 'chemical:read');
  const chemical = await chemicalRepository.findChemicalById(id);
  if (!chemical) throw notFound('Chemical not found');
  return chemical;
}

export async function createChemical(actor: Actor, input: CreateChemicalInput): Promise<Chemical> {
  return withTransaction(async () => {
    assertPermission(actor, 'chemical:manage');

    if (await chemicalRepository.codeExists(input.code)) {
      throw conflict(`A chemical with code ${input.code} already exists`);
    }

    const created = await chemicalRepository.createChemical(input, actor.userId);
    await writeAudit({
      userId: actor.userId,
      action: 'chemical.created',
      entityType: 'chemical',
      entityId: created.id,
      metadata: { code: input.code, name: input.name },
    });

    const chemical = await chemicalRepository.findChemicalById(created.id);
    if (!chemical) throw new AppError({ status: 500, code: 'INTERNAL_ERROR', message: 'Chemical vanished' });
    return chemical;
  });
}

export async function updateChemical(actor: Actor, id: string, input: UpdateChemicalInput): Promise<Chemical> {
  return withTransaction(async () => {
    assertPermission(actor, 'chemical:manage');
    const current = await getChemical(actor, id);

    if (input.code !== undefined && (await chemicalRepository.codeExists(input.code, id))) {
      throw conflict(`A chemical with code ${input.code} already exists`);
    }

    // The dose range is validated as a pair, so a partial update must be checked against
    // the stored half too.
    const min = input.doseMinMgL ?? current.doseMinMgL;
    const max = input.doseMaxMgL ?? current.doseMaxMgL;
    if (min !== null && max !== null && min > max) {
      throw new AppError({
        status: 422,
        code: 'VALIDATION_FAILED',
        message: 'Minimum dose cannot exceed maximum dose',
        details: [{ path: 'doseMinMgL', message: 'Minimum dose cannot exceed maximum dose' }],
      });
    }

    await chemicalRepository.updateChemical(id, input);
    await writeAudit({
      userId: actor.userId,
      action: input.isActive === false ? 'chemical.deactivated' : 'chemical.updated',
      entityType: 'chemical',
      entityId: id,
      metadata: { fields: Object.keys(input) },
    });

    return getChemical(actor, id);
  });
}

/** Soft delete: ledgers keep pointing at the product, so it is deactivated, never removed. */
export async function deactivateChemical(actor: Actor, id: string): Promise<Chemical> {
  return withTransaction(async () => {
    return updateChemical(actor, id, { isActive: false });
  });
}
