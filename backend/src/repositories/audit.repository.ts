import type pg from 'pg';
import { pool } from '../config/database.ts';
import type { AuditEntry } from '../models/audit.model.ts';

/** Append-only writes to `audit_logs`. Accepts a transaction client when atomicity matters. */
export async function insertAudit(entry: AuditEntry, client?: pg.PoolClient): Promise<void> {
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

  if (client) await client.query(sql, params);
  else await pool.query(sql, params);
}
