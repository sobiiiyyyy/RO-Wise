import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.ts';
import * as userController from '../controllers/user.controller.ts';
import { authenticate } from '../middlewares/authenticate.ts';
import { requirePermission } from '../middlewares/authorize.ts';
import { validateBody, validateQuery } from '../middlewares/validate.ts';
import { actorOf } from '../utils/request.ts';
import {
  createUserSchema,
  requestEmailChangeSchema,
  updateUserSchema,
  userListQuerySchema,
  verifyEmailChangeSchema,
} from '../validators/user.validator.ts';

/** Staff accounts — every route requires `user:manage` (super administrator). */
export const userRoutes: Router = Router();

userRoutes.use(authenticate, requirePermission('user:manage'));

/** Each request checks a password and sends mail, so it gets the same tight budget as recovery. */
const emailChangeLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: env.isTest ? 100_000 : 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again in 15 minutes.' } },
});

/** Creating an account or resetting a password sends mail too; counted per administrator. */
const credentialsMailLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: env.isTest ? 100_000 : 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => actorOf(req).userId,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many credential e-mails sent. Try again in 15 minutes.' } },
});

userRoutes.post('/me/email', emailChangeLimiter, validateBody(requestEmailChangeSchema), userController.requestEmailChange);
userRoutes.post('/me/email/verify', emailChangeLimiter, validateBody(verifyEmailChangeSchema), userController.confirmEmailChange);

userRoutes.get('/', validateQuery(userListQuerySchema), userController.listUsers);
userRoutes.post('/', validateBody(createUserSchema), credentialsMailLimiter, userController.createUser);
userRoutes.get('/:id', userController.getUser);
userRoutes.patch('/:id', validateBody(updateUserSchema), userController.updateUser);
userRoutes.post('/:id/reset-credentials', credentialsMailLimiter, userController.resetCredentials);
