import { Router } from 'express';
import * as inventoryController from '../controllers/inventory.controller.ts';
import { authenticate } from '../middlewares/authenticate.ts';
import { requirePermission } from '../middlewares/authorize.ts';
import { validateBody, validateQuery } from '../middlewares/validate.ts';
import {
  addStockItemSchema,
  consumptionQuerySchema,
  createInventoryTransactionSchema,
  inventoryTransactionQuerySchema,
  updateStockItemSchema,
} from '../validators/chemical.validator.ts';

/**
 * Plant chemical inventory, mounted at /plants/:plantId/inventory.
 * Plant scope is enforced in the service (404 for a plant outside the caller's reach).
 */
export const inventoryRoutes: Router = Router({ mergeParams: true });

inventoryRoutes.use(authenticate);

inventoryRoutes.get('/', requirePermission('inventory:read'), inventoryController.listStock);
inventoryRoutes.post('/', requirePermission('inventory:configure'), validateBody(addStockItemSchema), inventoryController.addStockItem);
inventoryRoutes.get(
  '/consumption',
  requirePermission('inventory:read'),
  validateQuery(consumptionQuerySchema),
  inventoryController.consumption
);
inventoryRoutes.patch(
  '/:chemicalId',
  requirePermission('inventory:configure'),
  validateBody(updateStockItemSchema),
  inventoryController.updateStockItem
);
inventoryRoutes.get(
  '/transactions',
  requirePermission('inventory:read'),
  validateQuery(inventoryTransactionQuerySchema),
  inventoryController.listTransactions
);
inventoryRoutes.post(
  '/transactions',
  requirePermission('inventory:transact'),
  validateBody(createInventoryTransactionSchema),
  inventoryController.recordTransaction
);
