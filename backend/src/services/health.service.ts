import { checkDatabase, type DatabaseHealth } from '../config/database.ts';
import { env } from '../config/env.ts';

/** Liveness and readiness information for the health endpoints. */
export function liveness() {
  return {
    status: 'ok' as const,
    service: env.APP_NAME,
    environment: env.NODE_ENV,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}

export async function databaseHealth(): Promise<DatabaseHealth> {
  return checkDatabase();
}
