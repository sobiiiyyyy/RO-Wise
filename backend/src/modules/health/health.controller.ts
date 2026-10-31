import type { Request, Response } from 'express';
import { env } from '../../config/env.ts';
import { AppError } from '../../config/errors.ts';
import { checkDatabase } from '../../db/pool.ts';
import { sendOk } from '../../lib/http.ts';

export function getHealth(_req: Request, res: Response): void {
  sendOk(res, {
    status: 'ok',
    service: env.APP_NAME,
    environment: env.NODE_ENV,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}

export async function getDatabaseHealth(_req: Request, res: Response): Promise<void> {
  const result = await checkDatabase();

  if (!result.ok) {
    throw new AppError({
      status: 503,
      code: 'DEPENDENCY_UNAVAILABLE',
      message: 'Database is not reachable',
      details: { error: result.error },
    });
  }

  sendOk(res, {
    status: 'ok',
    engine: 'postgresql',
    version: result.version,
    latencyMs: result.latencyMs,
  });
}
