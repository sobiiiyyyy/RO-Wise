import { Router } from 'express';
import * as chemicalController from '../controllers/chemical.controller.ts';
import { authenticate } from '../middlewares/authenticate.ts';
import { requirePermission } from '../middlewares/authorize.ts';
import { validateBody, validateQuery } from '../middlewares/validate.ts';
import {
  chemicalListQuerySchema,
  createChemicalSchema,
  updateChemicalSchema,
} from '../validators/chemical.validator.ts';

/** Chemical master data (global). */
export const chemicalRoutes: Router = Router();

chemicalRoutes.use(authenticate);

chemicalRoutes.get('/', requirePermission('chemical:read'), validateQuery(chemicalListQuerySchema), chemicalController.listChemicals);
chemicalRoutes.post('/', requirePermission('chemical:manage'), validateBody(createChemicalSchema), chemicalController.createChemical);
chemicalRoutes.get('/:id', requirePermission('chemical:read'), chemicalController.getChemical);
chemicalRoutes.patch('/:id', requirePermission('chemical:manage'), validateBody(updateChemicalSchema), chemicalController.updateChemical);
chemicalRoutes.delete('/:id', requirePermission('chemical:manage'), chemicalController.deactivateChemical);
