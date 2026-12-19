import { Router } from 'express';
import * as readingController from '../controllers/reading.controller.ts';
import { authenticate } from '../middlewares/authenticate.ts';
import { requirePermission } from '../middlewares/authorize.ts';
import { validateBody, validateQuery } from '../middlewares/validate.ts';
import {
  createReadingSchema,
  readingListQuerySchema,
  updateReadingSchema,
  voidReadingSchema,
} from '../validators/reading.validator.ts';

/**
 * Water-quality routes.
 *
 * Reads are scope-based (a user with no plants gets an empty list, not a 403);
 * writes carry a permission and are re-checked against plant scope in the service.
 */
export const readingRoutes: Router = Router();

readingRoutes.use(authenticate);

readingRoutes.get('/parameters', readingController.listParameters);
readingRoutes.get('/readings', validateQuery(readingListQuerySchema), readingController.listReadings);
readingRoutes.get('/readings/:id', readingController.getReading);

readingRoutes.post(
  '/readings',
  requirePermission('reading:create'),
  validateBody(createReadingSchema),
  readingController.createReading
);
readingRoutes.patch(
  '/readings/:id',
  requirePermission('reading:update'),
  validateBody(updateReadingSchema),
  readingController.updateReading
);
readingRoutes.post(
  '/readings/:id/void',
  requirePermission('reading:void'),
  validateBody(voidReadingSchema),
  readingController.voidReading
);
