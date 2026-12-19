import { createHash, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT, errors as joseErrors } from 'jose';
import type { GlobalRole } from '@ro-wise/shared';
import { env } from '../config/env.ts';
import { AppError } from './errors.ts';

/**
 * Token handling.
 *
 * Two different mechanisms, on purpose:
 *
 *  - Access token: a short-lived signed JWT (15 min). Sent in the Authorization
 *    header, held in memory by the client, never in localStorage.
 *  - Refresh token: an opaque random string (not a JWT) stored as a SHA-256 hash.
 *    Opaque because a self-contained JWT cannot be revoked; hashed so a database
 *    leak does not hand out live sessions.
 */

const SECRET = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const ISSUER = 'ro-wise';
const AUDIENCE = 'ro-wise-api';
const ALGORITHM = 'HS256';

export interface AccessTokenClaims {
  subject: string;
  email: string;
  role: GlobalRole;
  /** Seconds since epoch; set on verify only. */
  issuedAt?: number;
}

export function accessTokenTtlSeconds(): number {
  return env.ACCESS_TOKEN_TTL_MINUTES * 60;
}

export async function signAccessToken(claims: AccessTokenClaims): Promise<string> {
  return new SignJWT({ email: claims.email, role: claims.role })
    .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT' })
    .setSubject(claims.subject)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_MINUTES}m`)
    .sign(SECRET);
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  try {
    const { payload } = await jwtVerify(token, SECRET, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: [ALGORITHM],
    });

    const subject = payload.sub;
    const email = payload.email;
    const role = payload.role;

    if (typeof subject !== 'string' || typeof email !== 'string' || typeof role !== 'string') {
      throw new AppError({
        status: 401,
        code: 'TOKEN_INVALID',
        message: 'Access token is malformed',
      });
    }

    return { subject, email, role: role as GlobalRole, issuedAt: typeof payload.iat === 'number' ? payload.iat : 0 };
  } catch (error) {
    if (error instanceof AppError) throw error;

    // Expiry is a normal, expected condition — the client answers it with a refresh,
    // not with a forced logout, so it deserves a distinct code.
    if (error instanceof joseErrors.JWTExpired) {
      throw new AppError({
        status: 401,
        code: 'TOKEN_EXPIRED',
        message: 'Access token has expired',
        cause: error,
      });
    }

    throw new AppError({
      status: 401,
      code: 'TOKEN_INVALID',
      message: 'Access token is invalid',
      cause: error,
    });
  }
}

/** Refresh tokens carry 384 bits of entropy: unguessable, and short enough to store. */
export function generateRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}

/**
 * Refresh tokens are stored hashed. SHA-256 is appropriate here — unlike a
 * password, the input is already high-entropy random, so key stretching would add
 * cost without adding security.
 */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function refreshTokenExpiry(): Date {
  const expires = new Date();
  expires.setDate(expires.getDate() + env.REFRESH_TOKEN_TTL_DAYS);
  return expires;
}
