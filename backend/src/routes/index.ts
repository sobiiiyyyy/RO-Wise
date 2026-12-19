import { Router } from 'express';
import { authRoutes } from './auth.routes.ts';
import { calculationRoutes } from './calculation.routes.ts';
import { chemicalRoutes } from './chemical.routes.ts';
import { dashboardRoutes } from './dashboard.routes.ts';
import { healthRoutes } from './health.routes.ts';
import { inventoryRoutes } from './inventory.routes.ts';
import { plantRoutes } from './plant.routes.ts';
import { readingRoutes } from './reading.routes.ts';
import { userRoutes } from './user.routes.ts';

/**
 * API route table. Request flow for every endpoint:
 *
 *   route → middlewares (auth, permission, validation) → controller → service → repository → database
 *
 * The app mounts only this router; it never imports a controller directly.
 */
export const apiRouter: Router = Router();

apiRouter.use('/health', healthRoutes);
apiRouter.use('/auth', authRoutes);
apiRouter.use('/users', userRoutes);
apiRouter.use('/plants/:plantId/inventory', inventoryRoutes);
apiRouter.use('/plants', plantRoutes);
apiRouter.use('/water-quality', readingRoutes);
apiRouter.use('/chemicals', chemicalRoutes);
apiRouter.use('/dashboard', dashboardRoutes);
apiRouter.use('/calculations', calculationRoutes);
