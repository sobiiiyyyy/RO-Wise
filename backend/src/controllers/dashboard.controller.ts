import type { Request, Response } from 'express';
import type { DashboardQuery } from '@ro-wise/shared';
import { scopeOf } from '../models/common.model.ts';
import * as dashboardService from '../services/dashboard.service.ts';
import { actorOf } from '../utils/request.ts';
import { sendOk } from '../utils/response.ts';

export async function getSummary(req: Request, res: Response): Promise<void> {
  const query = (res.locals.query ?? { days: 30 }) as DashboardQuery;
  const summary = await dashboardService.buildSummary(scopeOf(actorOf(req)), {
    plantId: query.plantId,
    days: query.days,
  });
  sendOk(res, summary);
}
