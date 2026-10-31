import { Router } from 'express';
import { dashboardQuerySchema } from '@ro-wise/shared';
import { authenticate } from '../../middleware/authenticate.ts';
import { validateQuery } from '../../middleware/validate.ts';
import { summaryHandler } from './dashboard.controller.ts';

export const dashboardRoutes: Router = Router();

dashboardRoutes.use(authenticate);
dashboardRoutes.get('/summary', validateQuery(dashboardQuerySchema), summaryHandler);
