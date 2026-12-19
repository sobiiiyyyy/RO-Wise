import { Router } from 'express';
import * as dashboardController from '../controllers/dashboard.controller.ts';
import { authenticate } from '../middlewares/authenticate.ts';
import { validateQuery } from '../middlewares/validate.ts';
import { dashboardQuerySchema } from '../validators/dashboard.validator.ts';

export const dashboardRoutes: Router = Router();

dashboardRoutes.use(authenticate);
dashboardRoutes.get('/summary', validateQuery(dashboardQuerySchema), dashboardController.getSummary);
