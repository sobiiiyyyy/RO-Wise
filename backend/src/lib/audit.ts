import type pg from 'pg';
import { pool } from '../db/pool.ts';
import { logger } from './logger.ts';

/**
 * Audit trail writer.
 *
 * Deliberately fire-and-log rather than fire-and-forget: an audit failure must not
 * break the business operation (a user still logs in), but it must be loud in the
 * logs so it cannot pass unnoticed.
 *
 * Accepts an optional transaction client so an audit row can be committed or rolled
 * back atomically with the change it describes.
 */
export interface AuditEntry {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  plantId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

export async function writeAudit(entry: AuditEntry, client?: pg.PoolClient): Promise<void> {
  const sql = `
    INSERT INTO audit_logs (user_id, action, entity_type, entity_id, plant_id, ip, user_agent, metadata)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  `;
  const params = [
    entry.userId ?? null,
    entry.action,
    entry.entityType,
    entry.entityId ?? null,
    entry.plantId ?? null,
    entry.ip ?? null,
    entry.userAgent ?? null,
    JSON.stringify(entry.metadata ?? {}),
  ];

  try {
    if (client) await client.query(sql, params);
    else await pool.query(sql, params);
  } catch (error) {
    logger.error({ err: error, action: entry.action }, 'audit write failed');
  }
}

/** Extracts the client address for audit rows, tolerating IPv4-mapped IPv6. */
export function clientIp(ip: string | undefined): string | null {
  if (!ip) return null;
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}
