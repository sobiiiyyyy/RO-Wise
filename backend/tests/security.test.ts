import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { outbox } from '../src/services/mail.service.ts';
import { hashPassword } from '../src/utils/password.ts';
import { createTestUser, pool, resetOperationalData } from './helpers/db.ts';

const cookiesOf = (response: request.Response): string[] =>
  ([] as string[]).concat(response.headers['set-cookie'] ?? []);

const app = createApp();
const BASE = '/api/v1/auth';
// secrets-allow: fixed test fixtures, not credentials — the database is ro_wise_test
const PASSWORD = 'CorrectHorse9Battery';
// secrets-allow: fixed test fixture
const NEW_PASSWORD = 'Tidal-Basin-Valve-77';
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  await resetOperationalData();
  outbox.length = 0;
});

const user = () => createTestUser({ email: 'staff@example.com', passwordHash, fullName: 'Plant Staff' });

function codeFromMail(): string {
  const match = outbox.at(-1)?.text.match(/verification code is: (\d{6})/);
  if (!match?.[1]) throw new Error('no code in outbox');
  return match[1];
}

async function forgot(email = 'staff@example.com') {
  return request(app).post(`${BASE}/forgot-password`).send({ email });
}

describe('forgot password — request', () => {
  it('answers identically for known and unknown addresses (no enumeration)', async () => {
    await user();
    const known = await forgot();
    const unknown = await forgot('nobody@example.com');
    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body).toEqual(unknown.body);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.to).toBe('staff@example.com');
  });

  it('never stores the code in clear and sends nothing to inactive accounts', async () => {
    await user();
    await createTestUser({ email: 'gone@example.com', passwordHash, status: 'inactive' });
    await forgot();
    await forgot('gone@example.com');
    expect(outbox).toHaveLength(1);
    const row = await pool.query('SELECT code_hash FROM password_reset_requests');
    expect(row.rows).toHaveLength(1);
    expect(row.rows[0].code_hash).not.toContain(codeFromMail());
  });

  it('enforces a resend cooldown silently', async () => {
    await user();
    await forgot();
    const again = await forgot();
    expect(again.status).toBe(200);
    expect(outbox).toHaveLength(1);
  });

  it('sets no-store on auth responses', async () => {
    const response = await forgot('x@example.com');
    expect(response.headers['cache-control']).toBe('no-store');
  });
});

describe('forgot password — verify and reset', () => {
  it('walks the full flow and ends every existing session', async () => {
    await user();
    const login = await request(app).post(`${BASE}/login`).send({ email: 'staff@example.com', password: PASSWORD });
    const oldAccess = login.body.data.accessToken as string;
    const oldCookie = cookiesOf(login);

    await forgot();
    const verified = await request(app).post(`${BASE}/forgot-password/verify`).send({ email: 'staff@example.com', code: codeFromMail() });
    expect(verified.status).toBe(200);
    const { resetToken } = verified.body.data;

    // Wait past the 1 s iat slack so the old access token is provably older than the change.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const reset = await request(app).post(`${BASE}/reset-password`).send({ resetToken, newPassword: NEW_PASSWORD });
    expect(reset.status).toBe(200);

    expect(outbox.at(-1)?.subject).toMatch(/password was changed/i);
    expect((await request(app).post(`${BASE}/login`).send({ email: 'staff@example.com', password: PASSWORD })).status).toBe(401);
    expect((await request(app).post(`${BASE}/login`).send({ email: 'staff@example.com', password: NEW_PASSWORD })).status).toBe(200);

    // The access token issued before the reset is dead immediately, not in 15 minutes.
    const me = await request(app).get(`${BASE}/me`).set('authorization', `Bearer ${oldAccess}`);
    expect(me.status).toBe(401);
    // The old refresh cookie was revoked.
    expect((await request(app).post(`${BASE}/refresh`).set('Cookie', oldCookie)).status).toBe(401);

    // The reset token is single-use.
    // secrets-allow: fixed test fixture, not a credential — the database is ro_wise_test
    const replayPassword = 'Another-Fresh-Key-88';
    const replay = await request(app).post(`${BASE}/reset-password`).send({ resetToken, newPassword: replayPassword });
    expect(replay.status).toBe(400);
  }, 15_000);

  it('kills the code after five wrong guesses, even if the right code follows', async () => {
    await user();
    await forgot();
    const right = codeFromMail();
    const wrong = right === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      const attempt = await request(app).post(`${BASE}/forgot-password/verify`).send({ email: 'staff@example.com', code: wrong });
      expect(attempt.status).toBe(400);
      expect(attempt.body.error.code).toBe('INVALID_CODE');
    }
    const late = await request(app).post(`${BASE}/forgot-password/verify`).send({ email: 'staff@example.com', code: right });
    expect(late.status).toBe(400);
  });

  it('gives the same error for an unknown address as for a wrong code', async () => {
    await user();
    await forgot();
    const unknown = await request(app).post(`${BASE}/forgot-password/verify`).send({ email: 'nobody@example.com', code: '123456' });
    const wrong = await request(app).post(`${BASE}/forgot-password/verify`).send({ email: 'staff@example.com', code: '999999' });
    expect(unknown.status).toBe(wrong.status);
    expect(unknown.body.error.message).toBe(wrong.body.error.message);
  });

  it('rejects an expired code', async () => {
    await user();
    await forgot();
    await pool.query("UPDATE password_reset_requests SET expires_at = now() - interval '1 second'");
    const response = await request(app).post(`${BASE}/forgot-password/verify`).send({ email: 'staff@example.com', code: codeFromMail() });
    expect(response.status).toBe(400);
  });

  it('refuses weak or reused passwords without burning the reset token', async () => {
    await user();
    await forgot();
    const verified = await request(app).post(`${BASE}/forgot-password/verify`).send({ email: 'staff@example.com', code: codeFromMail() });
    const { resetToken } = verified.body.data;

    for (const weak of ['Password12345', 'Qwerty123456A', 'Staff0000000Aa', PASSWORD]) {
      const response = await request(app).post(`${BASE}/reset-password`).send({ resetToken, newPassword: weak });
      expect(response.status, weak).toBe(422);
      expect(response.body.error.code).toBe('WEAK_PASSWORD');
    }
    const ok = await request(app).post(`${BASE}/reset-password`).send({ resetToken, newPassword: NEW_PASSWORD });
    expect(ok.status).toBe(200);
  });
});

describe('session hardening', () => {
  it('times out a refresh token unused beyond the idle window', async () => {
    await user();
    const login = await request(app).post(`${BASE}/login`).send({ email: 'staff@example.com', password: PASSWORD });
    await pool.query("UPDATE refresh_tokens SET created_at = now() - interval '2 hours'");
    const refreshed = await request(app).post(`${BASE}/refresh`).set('Cookie', cookiesOf(login));
    expect(refreshed.status).toBe(401);
    expect(refreshed.body.error.code).toBe('SESSION_TIMEOUT');
  });

  it('signs out every device on request', async () => {
    await user();
    const a = await request(app).post(`${BASE}/login`).send({ email: 'staff@example.com', password: PASSWORD });
    const b = await request(app).post(`${BASE}/login`).send({ email: 'staff@example.com', password: PASSWORD });
    const response = await request(app).post(`${BASE}/logout-all`).set('authorization', `Bearer ${a.body.data.accessToken}`);
    expect(response.status).toBe(200);
    expect(response.body.data.revokedSessions).toBeGreaterThanOrEqual(2);
    expect((await request(app).post(`${BASE}/refresh`).set('Cookie', cookiesOf(b))).status).toBe(401);
  });

  it('e-mails the owner when the account locks', async () => {
    await user();
    for (let i = 0; i < 5; i += 1) {
      await request(app).post(`${BASE}/login`).send({ email: 'staff@example.com', password: 'WrongPassword1' });
    }
    expect(outbox.at(-1)?.subject).toMatch(/account locked/i);
  });

  it('blocks a guessable password on change', async () => {
    await user();
    const login = await request(app).post(`${BASE}/login`).send({ email: 'staff@example.com', password: PASSWORD });
    const response = await request(app)
      .patch(`${BASE}/password`)
      .set('authorization', `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: PASSWORD, newPassword: 'Welcome2026Aa!' });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('WEAK_PASSWORD');
  });
});
