import type { Request } from 'express';
import type { Actor, RequestContext } from '../models/common.model.ts';
import { unauthenticated } from './errors.ts';

/**
 * Request → domain helpers used by every controller, so no controller re-implements
 * "who is calling" or "where from".
 */

/** The authenticated caller as a domain Actor. Throws 401 if the route forgot `authenticate`. */
export function actorOf(req: Request): Actor {
  const principal = req.principal;
  if (!principal) throw unauthenticated('Authentication required');

  return {
    userId: principal.userId,
    globalRole: principal.globalRole,
    permissions: principal.permissions,
  };
}

export function contextOf(req: Request): RequestContext {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}

/** Route parameter as a string (Express 5 types params loosely). */
export function paramOf(req: Request, name: string): string {
  return String(req.params[name] ?? '');
}

/** Extracts the client address for audit rows, tolerating IPv4-mapped IPv6. */
export function clientIp(ip: string | undefined): string | null {
  if (!ip) return null;
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}
