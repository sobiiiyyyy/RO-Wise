import type { Request, Response } from 'express';
import type {
  AddStockItemInput,
  ConsumptionQuery,
  CreateInventoryTransactionInput,
  InventoryTransactionQuery,
  UpdateStockItemInput,
} from '@ro-wise/shared';
import * as inventoryService from '../services/inventory.service.ts';
import { actorOf, paramOf } from '../utils/request.ts';
import { sendCreated, sendOk } from '../utils/response.ts';

/** Per-plant chemical inventory controller (mounted at /plants/:plantId/inventory). */

export async function listStock(req: Request, res: Response): Promise<void> {
  sendOk(res, await inventoryService.listStock(actorOf(req), paramOf(req, 'plantId')));
}

export async function addStockItem(req: Request, res: Response): Promise<void> {
  const item = await inventoryService.addStockItem(
    actorOf(req),
    paramOf(req, 'plantId'),
    req.body as AddStockItemInput
  );
  sendCreated(res, item);
}

export async function updateStockItem(req: Request, res: Response): Promise<void> {
  const item = await inventoryService.updateReorderLevel(
    actorOf(req),
    paramOf(req, 'plantId'),
    paramOf(req, 'chemicalId'),
    (req.body as UpdateStockItemInput).reorderLevel
  );
  sendOk(res, item);
}

export async function listTransactions(req: Request, res: Response): Promise<void> {
  const query = (res.locals.query ?? { page: 1, pageSize: 20 }) as InventoryTransactionQuery;
  const { items, meta } = await inventoryService.listTransactions(actorOf(req), paramOf(req, 'plantId'), query);
  sendOk(res, items, meta);
}

export async function recordTransaction(req: Request, res: Response): Promise<void> {
  const transaction = await inventoryService.recordTransaction(
    actorOf(req),
    paramOf(req, 'plantId'),
    req.body as CreateInventoryTransactionInput
  );
  sendCreated(res, transaction);
}

export async function consumption(req: Request, res: Response): Promise<void> {
  const query = (res.locals.query ?? { days: 30 }) as ConsumptionQuery;
  sendOk(res, await inventoryService.consumption(actorOf(req), paramOf(req, 'plantId'), query.days));
}
