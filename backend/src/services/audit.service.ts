import { currentClient } from '../config/database.ts';
import type pg from 'pg';
import type { AuditEntry } from '../models/audit.model.ts';
import * as auditRepository from '../repositories/audit.repository.ts';
import { logger } from '../utils/logger.ts';

export type { AuditEntry };

/** Operational changes and their audit entry commit together. Standalone authentication attempts log audit failures. */
export async function writeAudit(entry: AuditEntry, client?: pg.PoolClient): Promise<void> {
  try {
    await auditRepository.insertAudit(entry, client ?? currentClient());
  } catch (error) {
    if (client || currentClient()) throw error;
    logger.error({ err: error, action: entry.action }, 'audit write failed');
  }
}
