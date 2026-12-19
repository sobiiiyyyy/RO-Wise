import { describe, expect, it } from 'vitest';
import { AppError } from '../src/utils/errors.ts';
import { decoyHash, hashPassword, verifyPassword } from '../src/utils/password.ts';
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  verifyAccessToken,
} from '../src/utils/tokens.ts';

describe('password hashing', () => {
  it('never stores the plain password and verifies correctly', async () => {
    const hash = await hashPassword('CorrectHorse9Battery');

    expect(hash).not.toContain('CorrectHorse9Battery');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    await expect(verifyPassword(hash, 'CorrectHorse9Battery')).resolves.toBe(true);
    await expect(verifyPassword(hash, 'CorrectHorse9BatterY')).resolves.toBe(false);
  });

  it('salts every hash — same password, different output', async () => {
    const first = await hashPassword('CorrectHorse9Battery');
    const second = await hashPassword('CorrectHorse9Battery');

    expect(first).not.toBe(second);
    await expect(verifyPassword(first, 'CorrectHorse9Battery')).resolves.toBe(true);
    await expect(verifyPassword(second, 'CorrectHorse9Battery')).resolves.toBe(true);
  });

  it('treats a corrupt hash as a failed verification, not an exception', async () => {
    await expect(verifyPassword('not-a-hash', 'CorrectHorse9Battery')).resolves.toBe(false);
  });

  it('uses a stable decoy hash for timing equalisation', async () => {
    const first = await decoyHash();
    const second = await decoyHash();
    expect(first).toBe(second);
  });
});

describe('access tokens', () => {
  const claims = { subject: '11111111-1111-4111-8111-111111111111', email: 'a@example.com', role: 'user' as const };

  it('signs and verifies a token', async () => {
    const token = await signAccessToken(claims);
    const decoded = await verifyAccessToken(token);

    expect(decoded.subject).toBe(claims.subject);
    expect(decoded.email).toBe(claims.email);
    expect(decoded.role).toBe('user');
  });

  it('rejects a tampered signature', async () => {
    const token = await signAccessToken(claims);
    const [header, payload] = token.split('.');

    await expect(verifyAccessToken(`${header}.${payload}.forgedsignature`)).rejects.toMatchObject({
      code: 'TOKEN_INVALID',
    });
  });

  it('rejects a token signed with a different secret', async () => {
    // A structurally valid JWT is not enough: the signature must match our key.
    const { SignJWT } = await import('jose');
    const forged = await new SignJWT({ email: claims.email, role: 'super_admin' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.subject)
      .setIssuer('ro-wise')
      .setAudience('ro-wise-api')
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('a-different-secret-that-is-long-enough'));

    await expect(verifyAccessToken(forged)).rejects.toBeInstanceOf(AppError);
  });

  it('throws a distinct TOKEN_INVALID for garbage input', async () => {
    await expect(verifyAccessToken('not.a.token')).rejects.toMatchObject({ code: 'TOKEN_INVALID' });
  });
});

describe('refresh tokens', () => {
  it('generates high-entropy, unique values', () => {
    const tokens = new Set(Array.from({ length: 50 }, () => generateRefreshToken()));
    expect(tokens.size).toBe(50);
    for (const token of tokens) expect(token.length).toBeGreaterThanOrEqual(60);
  });

  it('hashes deterministically to a fixed-length digest', () => {
    const token = generateRefreshToken();
    expect(hashRefreshToken(token)).toBe(hashRefreshToken(token));
    expect(hashRefreshToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRefreshToken(token)).not.toBe(hashRefreshToken(generateRefreshToken()));
  });

  it('never stores the raw token — the hash does not contain it', () => {
    const token = generateRefreshToken();
    expect(hashRefreshToken(token)).not.toContain(token);
  });
});
