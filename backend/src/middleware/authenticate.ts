import type { RequestHandler } from 'express';
import { unauthenticated } from '../config/errors.ts';
import { verifyAccessToken } from '../lib/tokens.ts';
import { loadPrincipal } from '../modules/auth/auth.service.ts';

/**
 * Verifies the Bearer access token and attaches the effective identity.
 *
 * Two checks, not one: the signature proves the token was issued by us, and the
 * database load proves the account still exists, is still active, and still holds
 * the permissions the token claims. A deleted or deactivated user therefore loses
 * access immediately rather than when the token happens to expire.
 */
export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const header = req.header('authorization') ?? '';
    const [scheme, token] = header.split(' ');

    if (!token || scheme?.toLowerCase() !== 'bearer') {
      next(unauthenticated('Authentication required'));
      return;
    }

    const claims = await verifyAccessToken(token);
    const principal = await loadPrincipal(claims.subject);

    if (!principal) {
      next(unauthenticated('Account is no longer active'));
      return;
    }

    req.principal = principal;
    next();
  } catch (error) {
    next(error);
  }
};
