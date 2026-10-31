import { Router } from 'express';
import {
  addMemberSchema,
  createPlantSchema,
  plantListQuerySchema,
  updateMemberSchema,
  updatePlantSchema,
} from '@ro-wise/shared';
import { authenticate } from '../../middleware/authenticate.ts';
import { requirePermission } from '../../middleware/authorize.ts';
import { validateBody, validateQuery } from '../../middleware/validate.ts';
import {
  addMemberHandler,
  archiveHandler,
  createHandler,
  getHandler,
  listHandler,
  listMembersHandler,
  removeMemberHandler,
  updateHandler,
  updateMemberHandler,
} from './plants.controller.ts';

/**
 * Plant routes.
 *
 * Reads are gated by *scope* inside the service, not by a permission: a user with no
 * plant assignments should see an empty list, not a 403. Writes are gated by
 * permission here and re-checked in the service, which also enforces scope.
 */
export const plantsRoutes: Router = Router();

plantsRoutes.use(authenticate);

plantsRoutes.get('/', validateQuery(plantListQuerySchema), listHandler);
plantsRoutes.post('/', requirePermission('plant:create'), validateBody(createPlantSchema), createHandler);

plantsRoutes.get('/:id', getHandler);
plantsRoutes.patch('/:id', requirePermission('plant:update'), validateBody(updatePlantSchema), updateHandler);
plantsRoutes.delete('/:id', requirePermission('plant:archive'), archiveHandler);

plantsRoutes.get('/:id/members', listMembersHandler);
plantsRoutes.post(
  '/:id/members',
  requirePermission('plant:members:manage'),
  validateBody(addMemberSchema),
  addMemberHandler
);
plantsRoutes.patch(
  '/:id/members/:userId',
  requirePermission('plant:members:manage'),
  validateBody(updateMemberSchema),
  updateMemberHandler
);
plantsRoutes.delete('/:id/members/:userId', requirePermission('plant:members:manage'), removeMemberHandler);
