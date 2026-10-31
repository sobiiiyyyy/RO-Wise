import { Router } from 'express';
import { convertSchema } from '@ro-wise/shared';
import { authenticate } from '../../middleware/authenticate.ts';
import { requirePermission } from '../../middleware/authorize.ts';
import { validateBody } from '../../middleware/validate.ts';
import { convertHandler, unitsHandler } from './calculations.controller.ts';

/**
 * Calculation endpoints.
 *
 * The first instalment of the calculation engine promised by the proposal: unit
 * conversion only. Dosing and RO performance formulas are deliberately excluded —
 * they encode engineering judgement that has to be validated against manufacturer
 * documentation and a domain expert before it ships (FYP-I final phase F2/F3).
 */
export const calculationsRoutes: Router = Router();

calculationsRoutes.use(authenticate);
calculationsRoutes.get('/units', unitsHandler);
calculationsRoutes.post('/convert', requirePermission('calculation:run'), validateBody(convertSchema), convertHandler);
