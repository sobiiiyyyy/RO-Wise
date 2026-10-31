import type { Request, Response } from 'express';
import type { DashboardQuery } from '@ro-wise/shared';
import { unauthenticated } from '../../config/errors.ts';
import { sendOk } from '../../lib/http.ts';
import * as repository from './dashboard.repository.ts';

/**
 * Dashboard controller.
 *
 * There is no service layer here on purpose: the endpoint is a read-only assembly of
 * aggregates with no business rules beyond scope, which the repository enforces in
 * SQL. Adding a pass-through service would be ceremony, not design.
 */
export async function summaryHandler(req: Request, res: Response): Promise<void> {
  const principal = req.principal;
  if (!principal) throw unauthenticated('Authentication required');

  const query = (res.locals.query ?? { days: 30 }) as DashboardQuery;

  const summary = await repository.buildSummary(
    { isSuperAdmin: principal.globalRole === 'super_admin', userId: principal.userId },
    { plantId: query.plantId, days: query.days }
  );

  sendOk(res, summary);
}
