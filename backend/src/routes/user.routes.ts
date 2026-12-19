import { Router } from 'express';
import * as userController from '../controllers/user.controller.ts';
import { authenticate } from '../middlewares/authenticate.ts';
import { requirePermission } from '../middlewares/authorize.ts';
import { validateBody, validateQuery } from '../middlewares/validate.ts';
import { createUserSchema, updateUserSchema, userListQuerySchema } from '../validators/user.validator.ts';

/** Staff accounts — every route requires `user:manage` (super administrator). */
export const userRoutes: Router = Router();

userRoutes.use(authenticate, requirePermission('user:manage'));

userRoutes.get('/', validateQuery(userListQuerySchema), userController.listUsers);
userRoutes.post('/', validateBody(createUserSchema), userController.createUser);
userRoutes.get('/:id', userController.getUser);
userRoutes.patch('/:id', validateBody(updateUserSchema), userController.updateUser);
userRoutes.post('/:id/reset-credentials', userController.resetCredentials);
