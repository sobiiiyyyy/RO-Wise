import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { hashPassword } from '../src/utils/password.ts';
import { addMembership, createTestPlant, createTestUser, resetOperationalData } from './helpers/db.ts';

const app = createApp();
// secrets-allow: fixed test fixture, not a credential — the database is ro_wise_test
const PASSWORD = 'CorrectHorse9Battery';
const BASE = '/api/v1/auth';

let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  await resetOperationalData();
});

async function makeUser(
  overrides: Partial<Parameters<typeof createTestUser>[0]> & { email: string }
) {
  return createTestUser({ passwordHash, fullName: 'Test User', ...overrides });
}

function refreshCookieFrom(response: request.Response): string | undefined {
  const header = response.headers['set-cookie'];
  const cookies = Array.isArray(header) ? header : header ? [header] : [];
  const cookie = cookies.find((value: string) => value.startsWith('ro_wise_rt='));
  return cookie?.split(';')[0]?.split('=')[1];
}

describe('POST /auth/bootstrap', () => {
  it('creates the first super admin', async () => {
    const response = await request(app).post(`${BASE}/bootstrap`).send({
      email: 'owner@example.com',
      fullName: 'Owner One',
      password: 'BootstrapPass1',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.user.globalRole).toBe('super_admin');
    expect(response.body.data.user.permissions).toContain('user:manage');
  });

  it('refuses a second bootstrap — the endpoint closes itself', async () => {
    await makeUser({ email: 'existing@example.com' });

    const response = await request(app).post(`${BASE}/bootstrap`).send({
      email: 'intruder@example.com',
      fullName: 'Intruder',
      password: 'BootstrapPass1',
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
  });

  it('enforces the shared password policy', async () => {
    const response = await request(app).post(`${BASE}/bootstrap`).send({
      email: 'weak@example.com',
      fullName: 'Weak Pass',
      password: 'short',
    });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_FAILED');
  });
});

describe('POST /auth/login', () => {
  it('returns an access token and sets an httpOnly refresh cookie', async () => {
    await makeUser({ email: 'engineer@example.com' });

    const response = await request(app)
      .post(`${BASE}/login`)
      .send({ email: 'engineer@example.com', password: PASSWORD });

    expect(response.status).toBe(200);
    expect(typeof response.body.data.accessToken).toBe('string');
    expect(response.body.data.expiresIn).toBeGreaterThan(0);

    // The refresh token must never appear in the body — only in the cookie.
    expect(JSON.stringify(response.body)).not.toContain('refreshToken');

    const setCookie = ([] as string[]).concat(response.headers['set-cookie'] ?? []).join(';');
    expect(setCookie).toContain('ro_wise_rt=');
    expect(setCookie.toLowerCase()).toContain('httponly');
    expect(setCookie.toLowerCase()).toContain('samesite=strict');
  });

  it('is case-insensitive about the e-mail', async () => {
    await makeUser({ email: 'mixed@example.com' });

    const response = await request(app)
      .post(`${BASE}/login`)
      .send({ email: 'MiXeD@ExAmPlE.cOm', password: PASSWORD });

    expect(response.status).toBe(200);
  });

  it('rejects a wrong password without revealing whether the account exists', async () => {
    await makeUser({ email: 'known@example.com' });

    const wrongPassword = await request(app)
      .post(`${BASE}/login`)
      .send({ email: 'known@example.com', password: 'WrongPassword1' });
    const unknownEmail = await request(app)
      .post(`${BASE}/login`)
      .send({ email: 'nobody@example.com', password: 'WrongPassword1' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(unknownEmail.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
  });

  it('locks the account after the configured number of failures', async () => {
    await makeUser({ email: 'target@example.com' });

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await request(app)
        .post(`${BASE}/login`)
        .send({ email: 'target@example.com', password: 'WrongPassword1' });
      expect(response.status).toBe(401);
    }

    const fifth = await request(app)
      .post(`${BASE}/login`)
      .send({ email: 'target@example.com', password: 'WrongPassword1' });
    expect(fifth.status).toBe(423);
    expect(fifth.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(fifth.body.error.details.retryAfterSeconds).toBeGreaterThan(0);

    // The lock applies even to the correct password.
    const correctWhileLocked = await request(app)
      .post(`${BASE}/login`)
      .send({ email: 'target@example.com', password: PASSWORD });
    expect(correctWhileLocked.status).toBe(423);
  });

  it('refuses an inactive account', async () => {
    await makeUser({ email: 'disabled@example.com', status: 'inactive' });

    const response = await request(app)
      .post(`${BASE}/login`)
      .send({ email: 'disabled@example.com', password: PASSWORD });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('records a successful login timestamp', async () => {
    const user = await makeUser({ email: 'stamp@example.com' });
    await request(app).post(`${BASE}/login`).send({ email: user.email, password: PASSWORD });

    const me = await request(app)
      .get(`${BASE}/me`)
      .set('authorization', `Bearer ${await tokenFor(user.email)}`);
    expect(me.body.data.lastLoginAt).not.toBeNull();
  });
});

describe('GET /auth/me', () => {
  it('returns the identity with permissions derived from plant membership', async () => {
    const user = await makeUser({ email: 'op@example.com' });
    const plantId = await createTestPlant('TST-01', 'Test Plant');
    await addMembership(plantId, user.id, 'operator');

    const response = await request(app)
      .get(`${BASE}/me`)
      .set('authorization', `Bearer ${await tokenFor(user.email)}`);

    expect(response.status).toBe(200);
    expect(response.body.data.email).toBe('op@example.com');
    expect(response.body.data.permissions).toEqual(
      expect.arrayContaining(['reading:create', 'reading:read'])
    );
    expect(response.body.data.permissions).not.toContain('user:manage');
    expect(response.body.data.plants).toHaveLength(1);
    expect(response.body.data.plants[0]).toMatchObject({ code: 'TST-01', role: 'operator' });
  });

  it('rejects a request without a token', async () => {
    const response = await request(app).get(`${BASE}/me`);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects a tampered token', async () => {
    await makeUser({ email: 'tamper@example.com' });
    const token = await tokenFor('tamper@example.com');

    const response = await request(app)
      .get(`${BASE}/me`)
      .set('authorization', `Bearer ${token.slice(0, -3)}abc`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('TOKEN_INVALID');
  });

  it('rejects a token whose user was deleted', async () => {
    const user = await makeUser({ email: 'gone@example.com' });
    const token = await tokenFor(user.email);

    const { pool } = await import('./helpers/db.ts');
    await pool.query('DELETE FROM users WHERE id = $1', [user.id]);

    const response = await request(app).get(`${BASE}/me`).set('authorization', `Bearer ${token}`);
    expect(response.status).toBe(401);
  });
});

describe('POST /auth/refresh — rotation and replay detection', () => {
  it('rotates the cookie and issues a fresh access token', async () => {
    await makeUser({ email: 'rotate@example.com' });
    const login = await request(app)
      .post(`${BASE}/login`)
      .send({ email: 'rotate@example.com', password: PASSWORD });
    const firstCookie = refreshCookieFrom(login);

    const refreshed = await request(app)
      .post(`${BASE}/refresh`)
      .set('cookie', `ro_wise_rt=${firstCookie}`);

    expect(refreshed.status).toBe(200);
    expect(typeof refreshed.body.data.accessToken).toBe('string');
    expect(refreshCookieFrom(refreshed)).toBeDefined();
    expect(refreshCookieFrom(refreshed)).not.toBe(firstCookie);
  });

  it('detects replay of a rotated token and kills the whole family', async () => {
    await makeUser({ email: 'replay@example.com' });
    const login = await request(app)
      .post(`${BASE}/login`)
      .send({ email: 'replay@example.com', password: PASSWORD });
    const firstCookie = refreshCookieFrom(login);

    const rotated = await request(app)
      .post(`${BASE}/refresh`)
      .set('cookie', `ro_wise_rt=${firstCookie}`);
    const secondCookie = refreshCookieFrom(rotated);

    // An attacker replays the token the legitimate client already exchanged.
    const replay = await request(app)
      .post(`${BASE}/refresh`)
      .set('cookie', `ro_wise_rt=${firstCookie}`);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // …which must also invalidate the attacker's successor token.
    const afterRevocation = await request(app)
      .post(`${BASE}/refresh`)
      .set('cookie', `ro_wise_rt=${secondCookie}`);
    expect(afterRevocation.status).toBe(401);
  });

  it('rejects a refresh with no cookie', async () => {
    const response = await request(app).post(`${BASE}/refresh`);
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });
});

describe('POST /auth/logout', () => {
  it('revokes the refresh family', async () => {
    await makeUser({ email: 'logout@example.com' });
    const login = await request(app)
      .post(`${BASE}/login`)
      .send({ email: 'logout@example.com', password: PASSWORD });
    const cookie = refreshCookieFrom(login);
    const accessToken = login.body.data.accessToken;

    const logout = await request(app)
      .post(`${BASE}/logout`)
      .set('authorization', `Bearer ${accessToken}`)
      .set('cookie', `ro_wise_rt=${cookie}`);
    expect(logout.status).toBe(200);

    const reuse = await request(app).post(`${BASE}/refresh`).set('cookie', `ro_wise_rt=${cookie}`);
    expect(reuse.status).toBe(401);
  });
});

describe('PATCH /auth/password', () => {
  it('rejects a wrong current password', async () => {
    const user = await makeUser({ email: 'pw1@example.com' });

    const response = await request(app)
      .patch(`${BASE}/password`)
      .set('authorization', `Bearer ${await tokenFor(user.email)}`)
      .send({ currentPassword: 'NotMyPassword1', newPassword: 'BrandNewPass123' });

    expect(response.status).toBe(400);
  });

  it('changes the password and revokes every session', async () => {
    const user = await makeUser({ email: 'pw2@example.com' });
    const login = await request(app)
      .post(`${BASE}/login`)
      .send({ email: user.email, password: PASSWORD });
    const cookie = refreshCookieFrom(login);

    const response = await request(app)
      .patch(`${BASE}/password`)
      .set('authorization', `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: PASSWORD, newPassword: 'BrandNewPass123' });

    expect(response.status).toBe(200);
    expect(response.body.data.revokedSessions).toBeGreaterThanOrEqual(1);

    // Old refresh token is dead.
    const reuse = await request(app).post(`${BASE}/refresh`).set('cookie', `ro_wise_rt=${cookie}`);
    expect(reuse.status).toBe(401);

    // Old password no longer works, new one does.
    const oldLogin = await request(app)
      .post(`${BASE}/login`)
      .send({ email: user.email, password: PASSWORD });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post(`${BASE}/login`)
      .send({ email: user.email, password: 'BrandNewPass123' });
    expect(newLogin.status).toBe(200);
  });

  it('rejects reusing the same password', async () => {
    const user = await makeUser({ email: 'pw3@example.com' });

    const response = await request(app)
      .patch(`${BASE}/password`)
      .set('authorization', `Bearer ${await tokenFor(user.email)}`)
      .send({ currentPassword: PASSWORD, newPassword: PASSWORD });

    expect(response.status).toBe(422);
  });
});

/** Logs in and returns the access token. */
async function tokenFor(email: string): Promise<string> {
  const response = await request(app).post(`${BASE}/login`).send({ email, password: PASSWORD });
  return response.body.data.accessToken;
}
