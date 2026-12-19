import { hasPermission, type Permission } from '@ro-wise/shared';
import type { Actor } from '../models/common.model.ts';
import { forbidden } from './errors.ts';

/**
 * Service-level permission check. Routes check the same permission first; services
 * re-check so they are safe to call from anywhere (tests, future jobs, AI tools).
 */
export function assertPermission(actor: Actor, permission: Permission): void {
  if (!hasPermission(actor.permissions, permission)) {
    throw forbidden(`This action requires: ${permission}`);
  }
}
