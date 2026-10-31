import { Router } from 'express';
import { authRoutes } from '../modules/auth/auth.routes.ts';
import { calculationsRoutes } from '../modules/calculations/calculations.routes.ts';
import { dashboardRoutes } from '../modules/dashboard/dashboard.routes.ts';
import { healthRoutes } from '../modules/health/health.routes.ts';
import { plantsRoutes } from '../modules/plants/plants.routes.ts';
import { waterQualityRoutes } from '../modules/water-quality/readings.routes.ts';

/** Every feature module is mounted here; the app never imports a module directly. */
export const apiRouter: Router = Router();

apiRouter.use('/health', healthRoutes);
apiRouter.use('/auth', authRoutes);
apiRouter.use('/plants', plantsRoutes);
apiRouter.use('/water-quality', waterQualityRoutes);
apiRouter.use('/dashboard', dashboardRoutes);
apiRouter.use('/calculations', calculationsRoutes);
