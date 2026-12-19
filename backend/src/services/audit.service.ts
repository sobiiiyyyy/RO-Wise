import type pg from 'pg';
import type { AuditEntry } from '../models/audit.model.ts';
import * as auditRepository from '../repositories/audit.repository.ts';
import { logger } from '../utils/logger.ts';

export type { AuditEntry };

/**
 * Audit trail writer.
 *
 * Deliberately fire-and-log rather than fire-and-forget: an audit failure must not
 * break the business operation (a user still logs in), but it must be loud in the
 * logs so it cannot pass unnoticed.
 */
export async function writeAudit(entry: AuditEntry, client?: pg.PoolClient): Promise<void> {
  try {
    await auditRepository.insertAudit(entry, client);
  } catch (error) {
    logger.error({ err: error, action: entry.action }, 'audit write failed');
  }
}
