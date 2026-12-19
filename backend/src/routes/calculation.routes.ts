import { Router } from 'express';
import * as calculationController from '../controllers/calculation.controller.ts';
import { authenticate } from '../middlewares/authenticate.ts';
import { requirePermission } from '../middlewares/authorize.ts';
import { validateBody } from '../middlewares/validate.ts';
import { convertSchema, dosingRequestSchema, roPerformanceSchema } from '../validators/calculation.validator.ts';

/**
 * Calculation engine: unit conversion, RO performance (recovery, rejection, ΔP, flux)
 * and chemical dosing. Formulas and sources: docs/CALC_SPEC.md.
 */
export const calculationRoutes: Router = Router();

calculationRoutes.use(authenticate);
calculationRoutes.get('/units', calculationController.listUnits);
calculationRoutes.post(
  '/convert',
  requirePermission('calculation:run'),
  validateBody(convertSchema),
  calculationController.convertUnits
);
calculationRoutes.post(
  '/ro-performance',
  requirePermission('calculation:run'),
  validateBody(roPerformanceSchema),
  calculationController.roPerformance
);
calculationRoutes.post(
  '/dosing',
  requirePermission('calculation:run'),
  validateBody(dosingRequestSchema),
  calculationController.dosing
);
