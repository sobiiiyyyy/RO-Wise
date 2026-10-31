import type { RequestHandler } from 'express';
import { hasPermission, type Permission } from '@ro-wise/shared';
import { forbidden, unauthenticated } from '../config/errors.ts';

/**
 * Route guard: "this caller must hold these permissions".
 *
 * Deny-by-default by construction — a route without a guard is a route anyone can
 * reach, so every new route must state its requirement explicitly.
 *
 * Note what this does NOT do: it does not check *which* plant a record belongs to.
 * Route-level checks answer "may this user read readings at all"; the service layer
 * must still answer "may this user read *this* plant's readings". Conflating the two
 * is the classic IDOR bug, so both layers check.
 */
export function requirePermission(...required: Permission[]): RequestHandler {
  return (req, _res, next) => {
    const principal = req.principal;

    if (!principal) {
      next(unauthenticated('Authentication required'));
      return;
    }

    if (!hasPermission(principal.permissions, required)) {
      next(forbidden(`This action requires: ${required.join(', ')}`));
      return;
    }

    next();
  };
}
