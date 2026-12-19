import type { RequestHandler } from 'express';
import { AppError, unauthenticated } from '../utils/errors.ts';
import { verifyAccessToken } from '../utils/tokens.ts';
import { loadPrincipal } from '../services/auth.service.ts';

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

    // A token minted before the latest password change is dead, even if unexpired:
    // a reset or change must cut off whoever held the old credentials *now*, not in
    // up to 15 minutes. One second of slack covers JWT's whole-second iat.
    if (claims.issuedAt !== undefined && claims.issuedAt * 1000 + 1000 < principal.passwordChangedAt.getTime()) {
      next(new AppError({ status: 401, code: 'TOKEN_INVALID', message: 'Session ended because the password changed' }));
      return;
    }

    req.principal = principal;

    // An account holding an administrator-issued temporary password may only reach
    // the auth routes (me, change password, logout) until it sets its own password.
    if (principal.mustChangePassword && !req.baseUrl.endsWith('/auth')) {
      next(
        new AppError({
          status: 403,
          code: 'PASSWORD_CHANGE_REQUIRED',
          message: 'Change your temporary password before continuing',
        })
      );
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
};
