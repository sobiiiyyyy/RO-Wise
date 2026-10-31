import { Router } from 'express';
import { getDatabaseHealth, getHealth } from './health.controller.ts';

export const healthRoutes: Router = Router();

healthRoutes.get('/', getHealth);
healthRoutes.get('/db', getDatabaseHealth);
