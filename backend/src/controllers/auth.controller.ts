import type { CookieOptions, Request, Response } from 'express';
import { env } from '../config/env.ts';
import * as authService from '../services/auth.service.ts';
import * as passwordResetService from '../services/password-reset.service.ts';
import { unauthenticated } from '../utils/errors.ts';
import { contextOf as context } from '../utils/request.ts';
import { sendCreated, sendOk } from '../utils/response.ts';

/**
 * HTTP layer: translate request → service call → response.
 *
 * Everything security-relevant (the refresh cookie's flags, where the token lives)
 * is decided here; everything about *whether* a login is allowed lives in the
 * service. That split is what lets the service be tested without HTTP.
 */

export const REFRESH_COOKIE = 'ro_wise_rt';

/**
 * Native clients (React Native) have no trustworthy browser cookie jar: the
 * refresh token is handed back in the response body instead, stored by the app
 * in the platform keystore, and sent back in the request body. The header is
 * explicit so a web request can never accidentally receive a body token.
 */
export const CLIENT_HEADER = 'x-ro-client';
export const MOBILE_CLIENT = 'mobile';

function isMobileClient(req: Request): boolean {
  return req.get(CLIENT_HEADER) === MOBILE_CLIENT;
}

function bodyRefreshToken(req: Request): string | undefined {
  const value: unknown = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken;
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Cookie hardening:
 *  - httpOnly  : JavaScript cannot read it, so XSS cannot exfiltrate the session
 *  - sameSite  : 'strict' means no cross-site request ever carries it (CSRF defence)
 *  - secure    : HTTPS only in production
 *  - path      : scoped to the auth routes, so it is not sent with every API call
 */
function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'strict',
    path: `${env.API_PREFIX}/auth`,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, {
    ...cookieOptions(),
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
}

export async function bootstrap(req: Request, res: Response): Promise<void> {
  const user = await authService.bootstrap(req.body, context(req));
  sendCreated(res, { user });
}

export async function login(req: Request, res: Response): Promise<void> {
  sendOk(res, await authService.login(req.body, context(req)));
}

export async function verifyLogin(req: Request, res: Response): Promise<void> {
  const { tokens, user } = await authService.verifyLogin(req.body, context(req));

  if (isMobileClient(req)) {
    // Native app: the refresh token is returned once and stored in the device
    // keystore. No cookie is set — there is no browser to carry it.
    sendOk(res, {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
      user,
    });
    return;
  }

  setRefreshCookie(res, tokens.refreshToken);
  // The refresh token is deliberately absent from the body: it exists only as an
  // httpOnly cookie, which keeps it out of reach of any script on the page.
  sendOk(res, { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn, user });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  const mobile = isMobileClient(req);
  const presented = mobile ? bodyRefreshToken(req) : req.cookies?.[REFRESH_COOKIE];
  if (!presented || typeof presented !== 'string') {
    throw unauthenticated('No session to refresh');
  }

  const { tokens, user } = await authService.refresh(presented, context(req));

  if (mobile) {
    sendOk(res, {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
      user,
    });
    return;
  }

  setRefreshCookie(res, tokens.refreshToken);
  sendOk(res, { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn, user });
}

export async function logout(req: Request, res: Response): Promise<void> {
  const mobile = isMobileClient(req);
  const presented = mobile ? bodyRefreshToken(req) : req.cookies?.[REFRESH_COOKIE];
  await authService.logout(typeof presented === 'string' ? presented : undefined, req.principal?.userId ?? null);
  if (!mobile) clearRefreshCookie(res);
  sendOk(res, { loggedOut: true });
}

export async function me(req: Request, res: Response): Promise<void> {
  if (!req.principal) throw unauthenticated('Authentication required');
  sendOk(res, await authService.me(req.principal.userId));
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  if (!req.principal) throw unauthenticated('Authentication required');
  const result = await authService.changePassword(req.principal.userId, req.body, context(req));
  clearRefreshCookie(res);
  sendOk(res, { updated: true, revokedSessions: result.revokedSessions });
}

export async function logoutAll(req: Request, res: Response): Promise<void> {
  if (!req.principal) throw unauthenticated('Authentication required');
  const result = await authService.logoutAll(req.principal.userId, context(req));
  clearRefreshCookie(res);
  sendOk(res, { loggedOut: true, revokedSessions: result.revokedSessions });
}

/* ── account recovery ─────────────────────────────────────────────────────── */

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  sendOk(res, await passwordResetService.requestReset(req.body.email, context(req)));
}

export async function verifyResetCode(req: Request, res: Response): Promise<void> {
  sendOk(res, await passwordResetService.verifyCode(req.body.email, req.body.code, context(req)));
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  await passwordResetService.resetPassword(req.body.resetToken, req.body.newPassword, context(req));
  // Any refresh cookie this browser held belongs to a session that was just revoked.
  clearRefreshCookie(res);
  sendOk(res, { reset: true });
}
