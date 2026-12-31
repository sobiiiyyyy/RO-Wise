import type {
  AddStockItemInput,
  ConsumptionSeries,
  CreateInventoryTransactionInput,
  InventoryTransaction,
  InventoryTransactionQuery,
  PaginationMeta,
  StockItem,
} from '@ro-wise/shared';
import { withTransaction } from '../config/database.ts';
import { signedQuantity } from '../models/chemical.model.ts';
import type { Actor } from '../models/common.model.ts';
import * as chemicalRepository from '../repositories/chemical.repository.ts';
import * as inventoryRepository from '../repositories/inventory.repository.ts';
import { requirePlant } from './plant.service.ts';
import { AppError, conflict, notFound } from '../utils/errors.ts';
import { writeAudit } from './audit.service.ts';

/**
 * Basic chemical inventory per plant.
 *
 * Rules enforced here:
 *   • the plant must be in the caller's scope (404 otherwise, as everywhere)
 *   • a transaction can only be posted against a chemical the plant stocks
 *   • consumption and negative adjustments may not take the balance below zero
 *   • a movement sent twice with the same id is recorded once
 *   • only an inventory:configure holder may post adjustments or change stock settings
 */

export async function listStock(actor: Actor, plantId: string): Promise<StockItem[]> {
  await requirePlant(actor, plantId, 'inventory:read');
  return inventoryRepository.listStock(plantId);
}

export async function addStockItem(actor: Actor, plantId: string, input: AddStockItemInput): Promise<StockItem> {
  return withTransaction(async () => {
    await requirePlant(actor, plantId, 'inventory:configure');

    const chemical = await chemicalRepository.findChemicalById(input.chemicalId);
    if (!chemical || !chemical.isActive) throw notFound('Chemical not found');

    if (await inventoryRepository.findStockItem(plantId, input.chemicalId)) {
      throw conflict(`${chemical.name} is already stocked at this plant`);
    }

    await inventoryRepository.addStockItem(plantId, input.chemicalId, input.unit, input.reorderLevel);
    await writeAudit({
      userId: actor.userId,
      action: 'inventory.item_added',
      entityType: 'chemical',
      entityId: input.chemicalId,
      plantId,
      metadata: { unit: input.unit, reorderLevel: input.reorderLevel },
    });

    const item = await inventoryRepository.findStockItem(plantId, input.chemicalId);
    if (!item) throw new AppError({ status: 500, code: 'INTERNAL_ERROR', message: 'Stock item vanished' });
    return item;
  });
}

export async function updateReorderLevel(
  actor: Actor,
  plantId: string,
  chemicalId: string,
  reorderLevel: number
): Promise<StockItem> {
  return withTransaction(async () => {
    await requirePlant(actor, plantId, 'inventory:configure');

    if ((await inventoryRepository.updateReorderLevel(plantId, chemicalId, reorderLevel)) === 0) {
      throw notFound('This chemical is not stocked at this plant');
    }

    await writeAudit({
      userId: actor.userId,
      action: 'inventory.reorder_level_changed',
      entityType: 'chemical',
      entityId: chemicalId,
      plantId,
      metadata: { reorderLevel },
    });

    const item = await inventoryRepository.findStockItem(plantId, chemicalId);
    if (!item) throw notFound('This chemical is not stocked at this plant');
    return item;
  });
}

export async function listTransactions(
  actor: Actor,
  plantId: string,
  options: InventoryTransactionQuery
): Promise<{ items: InventoryTransaction[]; meta: PaginationMeta }> {
  await requirePlant(actor, plantId, 'inventory:read');
  return inventoryRepository.listTransactions(plantId, options);
}

export async function recordTransaction(
  actor: Actor,
  plantId: string,
  input: CreateInventoryTransactionInput
): Promise<InventoryTransaction> {
  return withTransaction(async () => {
    await requirePlant(actor, plantId, input.type === 'adjustment' ? 'inventory:configure' : 'inventory:transact');

    if (input.occurredAt && new Date(input.occurredAt).getTime() > Date.now() + 5 * 60_000) {
      throw new AppError({
        status: 422,
        code: 'VALIDATION_FAILED',
        message: 'Transaction time is in the future',
        details: [{ path: 'occurredAt', message: 'Cannot be in the future' }],
      });
    }

    const quantity = signedQuantity(input.type, input.quantity);
    const movement = {
      id: input.id ?? null,
      plantId,
      chemicalId: input.chemicalId,
      type: input.type,
      quantity,
      occurredAt: input.occurredAt ?? null,
      batchNumber: input.batchNumber ?? null,
      supplier: input.supplier ?? null,
      unitCost: input.unitCost ?? null,
      expiryDate: input.expiryDate ?? null,
      notes: input.notes ?? null,
      recordedBy: actor.userId,
    };

    const created = await withTransaction(async (client) => {
      if (!(await inventoryRepository.lockStockItem(client, plantId, input.chemicalId))) {
        throw notFound('This chemical is not stocked at this plant');
      }

      // Before the balance check: the first save may be what used up the stock.
      const repeat = input.id ? await inventoryRepository.findRepeat(client, movement) : null;
      if (repeat === 'different') {
        throw conflict('This movement was already saved with different details. Check the stock ledger before recording another.');
      }
      if (repeat === 'same') return null;

      if (quantity < 0) {
        const balance = await inventoryRepository.currentBalance(client, plantId, input.chemicalId);
        if (balance + quantity < -1e-9) {
          throw conflict(
            `Insufficient stock: balance is ${balance}, this ${input.type} would take it to ${
              Math.round((balance + quantity) * 1000) / 1000
            }`
          );
        }
      }

      return inventoryRepository.insertTransaction(client, movement);
    });

    if (created) {
      await writeAudit({
        userId: actor.userId,
        action: `inventory.${input.type}`,
        entityType: 'inventory_transaction',
        entityId: created.id,
        plantId,
        metadata: { chemicalId: input.chemicalId, quantity },
      });
    }

    const transaction = await inventoryRepository.findTransaction(created?.id ?? (input.id as string));
    if (!transaction) throw new AppError({ status: 500, code: 'INTERNAL_ERROR', message: 'Transaction vanished' });
    return transaction;
  });
}

export async function consumption(actor: Actor, plantId: string, days: number): Promise<ConsumptionSeries> {
  await requirePlant(actor, plantId, 'inventory:read');
  return inventoryRepository.consumptionSeries(plantId, days);
}
