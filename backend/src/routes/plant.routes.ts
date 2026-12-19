import { Router } from 'express';
import * as plantController from '../controllers/plant.controller.ts';
import { authenticate } from '../middlewares/authenticate.ts';
import { requirePermission } from '../middlewares/authorize.ts';
import { validateBody, validateQuery } from '../middlewares/validate.ts';
import {
  addMemberSchema,
  createPlantSchema,
  plantListQuerySchema,
  updateMemberSchema,
  updatePlantSchema,
} from '../validators/plant.validator.ts';

/**
 * Plant routes.
 *
 * Reads are gated by *scope* inside the service, not by a permission: a user with no
 * plant assignments should see an empty list, not a 403. Writes are gated by
 * permission here and re-checked in the service, which also enforces scope.
 */
export const plantRoutes: Router = Router();

plantRoutes.use(authenticate);

plantRoutes.get('/', validateQuery(plantListQuerySchema), plantController.listPlants);
plantRoutes.post('/', requirePermission('plant:create'), validateBody(createPlantSchema), plantController.createPlant);

plantRoutes.get('/:id', plantController.getPlant);
plantRoutes.patch('/:id', requirePermission('plant:update'), validateBody(updatePlantSchema), plantController.updatePlant);
plantRoutes.delete('/:id', requirePermission('plant:archive'), plantController.archivePlant);

plantRoutes.get('/:id/members', plantController.listMembers);
plantRoutes.post(
  '/:id/members',
  requirePermission('plant:members:manage'),
  validateBody(addMemberSchema),
  plantController.addMember
);
plantRoutes.patch(
  '/:id/members/:userId',
  requirePermission('plant:members:manage'),
  validateBody(updateMemberSchema),
  plantController.updateMember
);
plantRoutes.delete('/:id/members/:userId', requirePermission('plant:members:manage'), plantController.removeMember);
