import { Router } from 'express';
import {
  createReadingSchema,
  readingListQuerySchema,
  updateReadingSchema,
  voidReadingSchema,
} from '@ro-wise/shared';
import { authenticate } from '../../middleware/authenticate.ts';
import { requirePermission } from '../../middleware/authorize.ts';
import { validateBody, validateQuery } from '../../middleware/validate.ts';
import {
  createReadingHandler,
  getReadingHandler,
  listParametersHandler,
  listReadingsHandler,
  updateReadingHandler,
  voidReadingHandler,
} from './readings.controller.ts';

/**
 * Water-quality routes.
 *
 * Reads are scope-based (a user with no plants gets an empty list, not a 403);
 * writes carry a permission and are re-checked against plant scope in the service.
 */
export const waterQualityRoutes: Router = Router();

waterQualityRoutes.use(authenticate);

waterQualityRoutes.get('/parameters', listParametersHandler);
waterQualityRoutes.get('/readings', validateQuery(readingListQuerySchema), listReadingsHandler);
waterQualityRoutes.get('/readings/:id', getReadingHandler);

waterQualityRoutes.post(
  '/readings',
  requirePermission('reading:create'),
  validateBody(createReadingSchema),
  createReadingHandler
);
waterQualityRoutes.patch(
  '/readings/:id',
  requirePermission('reading:update'),
  validateBody(updateReadingSchema),
  updateReadingHandler
);
waterQualityRoutes.post(
  '/readings/:id/void',
  requirePermission('reading:void'),
  validateBody(voidReadingSchema),
  voidReadingHandler
);
