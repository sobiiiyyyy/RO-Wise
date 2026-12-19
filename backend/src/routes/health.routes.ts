import { Router } from 'express';
import * as healthController from '../controllers/health.controller.ts';

export const healthRoutes: Router = Router();

healthRoutes.get('/', healthController.getHealth);
healthRoutes.get('/db', healthController.getDatabaseHealth);
