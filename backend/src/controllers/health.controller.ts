import type { Request, Response } from 'express';
import * as healthService from '../services/health.service.ts';
import { AppError } from '../utils/errors.ts';
import { sendOk } from '../utils/response.ts';

export function getHealth(_req: Request, res: Response): void {
  sendOk(res, healthService.liveness());
}

export async function getDatabaseHealth(_req: Request, res: Response): Promise<void> {
  const result = await healthService.databaseHealth();

  if (!result.ok) {
    throw new AppError({
      status: 503,
      code: 'DEPENDENCY_UNAVAILABLE',
      message: 'Database is not reachable',
      details: { error: result.error },
    });
  }

  sendOk(res, { status: 'ok', engine: 'postgresql', version: result.version, latencyMs: result.latencyMs });
}
