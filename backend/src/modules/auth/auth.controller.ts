import type { CookieOptions, Request, Response } from 'express';
import { env } from '../../config/env.ts';
import { unauthenticated } from '../../config/errors.ts';
import { sendCreated, sendOk } from '../../lib/http.ts';
import type { RequestContext } from './auth.service.ts';
import * as service from './auth.service.ts';

/**
 * HTTP layer: translate request → service call → response.
 *
 * Everything security-relevant (the refresh cookie's flags, where the token lives)
 * is decided here; everything about *whether* a login is allowed lives in the
 * service. That split is what lets the service be tested without HTTP.
 */

export const REFRESH_COOKIE = 'ro_wise_rt';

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

function context(req: Request): RequestContext {
  return { ip: req.ip, userAgent: req.header('user-agent') };
}

export async function bootstrapHandler(req: Request, res: Response): Promise<void> {
  const user = await service.bootstrap(req.body, context(req));
  sendCreated(res, { user });
}

export async function loginHandler(req: Request, res: Response): Promise<void> {
  const { tokens, user } = await service.login(req.body, context(req));
  setRefreshCookie(res, tokens.refreshToken);
  // The refresh token is deliberately absent from the body: it exists only as an
  // httpOnly cookie, which keeps it out of reach of any script on the page.
  sendOk(res, { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn, user });
}

export async function refreshHandler(req: Request, res: Response): Promise<void> {
  const presented = req.cookies?.[REFRESH_COOKIE];
  if (!presented || typeof presented !== 'string') {
    throw unauthenticated('No session to refresh');
  }

  const { tokens, user } = await service.refresh(presented, context(req));
  setRefreshCookie(res, tokens.refreshToken);
  sendOk(res, { accessToken: tokens.accessToken, expiresIn: tokens.expiresIn, user });
}

export async function logoutHandler(req: Request, res: Response): Promise<void> {
  const presented = req.cookies?.[REFRESH_COOKIE];
  await service.logout(typeof presented === 'string' ? presented : undefined, req.principal?.userId ?? null);
  clearRefreshCookie(res);
  sendOk(res, { loggedOut: true });
}

export async function meHandler(req: Request, res: Response): Promise<void> {
  if (!req.principal) throw unauthenticated('Authentication required');
  sendOk(res, await service.me(req.principal.userId));
}

export async function changePasswordHandler(req: Request, res: Response): Promise<void> {
  if (!req.principal) throw unauthenticated('Authentication required');
  const result = await service.changePassword(req.principal.userId, req.body, context(req));
  clearRefreshCookie(res);
  sendOk(res, { updated: true, revokedSessions: result.revokedSessions });
}
