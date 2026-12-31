import { signIn } from './helpers/login.ts';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { outbox } from '../src/services/mail.service.ts';
import { generateTemporaryPassword, hashPassword } from '../src/utils/password.ts';
import { signAccessToken } from '../src/utils/tokens.ts';
import { passwordPolicy } from '@ro-wise/shared';
import { addMembership, createTestPlant, createTestUser, pool, resetOperationalData } from './helpers/db.ts';

const app = createApp();
// secrets-allow: fixed test fixture, not a credential — the database is ro_wise_test
const PASSWORD = 'CorrectHorse9Battery';
// secrets-allow: fixed test fixture, not a credential
const NEW_PASSWORD = 'MyOwnSecureKey2026';
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  await resetOperationalData();
  outbox.length = 0;
});

async function admin() {
  const user = await createTestUser({ email: 'admin@example.com', passwordHash, role: 'super_admin' });
  const token = await signAccessToken({ subject: user.id, email: user.email, role: 'super_admin' });
  return { user, auth: { authorization: `Bearer ${token}` } };
}

/** Pulls the temporary password out of the captured e-mail. */
function passwordFromMail(): string {
  const match = outbox.at(-1)?.text.match(/Temporary password:\s+(\S+)/);
  if (!match?.[1]) throw new Error('no temporary password in outbox');
  return match[1];
}

describe('temporary passwords', () => {
  it('always satisfy the password policy and never repeat', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const value = generateTemporaryPassword();
      expect(passwordPolicy.safeParse(value).success).toBe(true);
      seen.add(value);
    }
    expect(seen.size).toBe(200);
  });
});

describe('POST /users', () => {
  it('creates a staff account, assigns plants and e-mails the credentials', async () => {
    const { auth } = await admin();
    const plantId = await createTestPlant('RW-A', 'Plant A');

    const response = await request(app)
      .post('/api/v1/users')
      .set(auth)
      .send({ email: 'New.Operator@Example.com', fullName: 'New Operator', plants: [{ plantId, role: 'operator' }] });

    expect(response.status).toBe(201);
    expect(response.body.data.delivery.status).toBe('sent');
    expect(response.body.data.temporaryPassword).toBeUndefined(); // e-mailed, so never returned
    expect(response.body.data.user).toMatchObject({
      email: 'new.operator@example.com',
      mustChangePassword: true,
      plants: [{ plantId, role: 'operator' }],
    });

    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.to).toBe('new.operator@example.com');
    expect(outbox[0]?.html).toContain(passwordFromMail());

    const stored = await pool.query('SELECT password_hash FROM users WHERE email = $1', ['new.operator@example.com']);
    expect(stored.rows[0].password_hash).not.toContain(passwordFromMail());

    const audit = await pool.query("SELECT metadata FROM audit_logs WHERE action = 'user.created'");
    expect(JSON.stringify(audit.rows[0].metadata)).not.toContain(passwordFromMail());
  });

  it('rejects a duplicate e-mail and unknown plants', async () => {
    const { auth } = await admin();
    expect((await request(app).post('/api/v1/users').set(auth).send({ email: 'admin@example.com', fullName: 'Dup' })).status).toBe(409);
    const unknown = await request(app)
      .post('/api/v1/users')
      .set(auth)
      .send({ email: 'x@example.com', fullName: 'X Person', plants: [{ plantId: '9a40cc14-cf17-4e58-86c8-0cc3fa791c94', role: 'viewer' }] });
    expect(unknown.status).toBe(422);
  });

  it('is reserved for super administrators', async () => {
    const manager = await createTestUser({ email: 'mgr@example.com', passwordHash });
    const plantId = await createTestPlant('RW-B', 'Plant B');
    await addMembership(plantId, manager.id, 'plant_manager');
    const token = await signAccessToken({ subject: manager.id, email: manager.email, role: 'user' });
    const response = await request(app)
      .post('/api/v1/users')
      .set('authorization', `Bearer ${token}`)
      .send({ email: 'y@example.com', fullName: 'Y Person' });
    expect(response.status).toBe(403);
  });
});

describe('first sign-in', () => {
  it('forces a password change before any data can be reached', async () => {
    const { auth } = await admin();
    await request(app).post('/api/v1/users').set(auth).send({ email: 'staff@example.com', fullName: 'Staff Member' });
    const temporary = passwordFromMail();

    const login = await signIn(app, { email: 'staff@example.com', password: temporary });
    expect(login.status).toBe(200);
    expect(login.body.data.user.mustChangePassword).toBe(true);
    const bearer = { authorization: `Bearer ${login.body.data.accessToken}` };

    const blocked = await request(app).get('/api/v1/plants').set(bearer);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    expect((await request(app).get('/api/v1/auth/me').set(bearer)).status).toBe(200);

    const changed = await request(app)
      .patch('/api/v1/auth/password')
      .set(bearer)
      .send({ currentPassword: temporary, newPassword: NEW_PASSWORD });
    expect(changed.status).toBe(200);

    const again = await signIn(app, { email: 'staff@example.com', password: NEW_PASSWORD });
    expect(again.body.data.user.mustChangePassword).toBe(false);
    const plants = await request(app).get('/api/v1/plants').set('authorization', `Bearer ${again.body.data.accessToken}`);
    expect(plants.status).toBe(200);
  });

  it('refuses an expired temporary password', async () => {
    const { auth } = await admin();
    await request(app).post('/api/v1/users').set(auth).send({ email: 'late@example.com', fullName: 'Late Starter' });
    await pool.query("UPDATE users SET temp_password_expires_at = now() - interval '1 minute' WHERE email = 'late@example.com'");

    const login = await signIn(app, { email: 'late@example.com', password: passwordFromMail() });
    expect(login.status).toBe(401);
    expect(login.body.error.code).toBe('CREDENTIALS_EXPIRED');
  });
});

describe('managing accounts', () => {
  it('resets credentials: new e-mail, old password dead, sessions revoked', async () => {
    const { auth } = await admin();
    const created = await request(app).post('/api/v1/users').set(auth).send({ email: 'r@example.com', fullName: 'Reset Me' });
    const first = passwordFromMail();

    const reset = await request(app).post(`/api/v1/users/${created.body.data.user.id}/reset-credentials`).set(auth);
    expect(reset.status).toBe(200);
    expect(outbox).toHaveLength(2);
    const second = passwordFromMail();
    expect(second).not.toBe(first);

    expect((await signIn(app, { email: 'r@example.com', password: first })).status).toBe(401);
    expect((await signIn(app, { email: 'r@example.com', password: second })).status).toBe(200);
  });

  it('deactivates an account and blocks its next request', async () => {
    const { auth } = await admin();
    const created = await request(app).post('/api/v1/users').set(auth).send({ email: 'd@example.com', fullName: 'Leaving Soon' });
    const id = created.body.data.user.id as string;
    const login = await signIn(app, { email: 'd@example.com', password: passwordFromMail() });

    const response = await request(app).patch(`/api/v1/users/${id}`).set(auth).send({ status: 'inactive' });
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('inactive');

    const me = await request(app).get('/api/v1/auth/me').set('authorization', `Bearer ${login.body.data.accessToken}`);
    expect(me.status).toBe(401);
  });

  it('protects the administrator from locking themselves out', async () => {
    const { user, auth } = await admin();
    const self = await request(app).patch(`/api/v1/users/${user.id}`).set(auth).send({ status: 'inactive' });
    expect(self.status).toBe(409);
    const demote = await request(app).patch(`/api/v1/users/${user.id}`).set(auth).send({ globalRole: 'user' });
    expect(demote.status).toBe(409);
  });

  it('lists accounts with their plant roles', async () => {
    const { auth } = await admin();
    const plantId = await createTestPlant('RW-C', 'Plant C');
    await request(app).post('/api/v1/users').set(auth).send({ email: 'e@example.com', fullName: 'Plant Engineer', plants: [{ plantId, role: 'engineer' }] });

    const list = await request(app).get('/api/v1/users?search=engineer').set(auth);
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);
    expect(list.body.data[0].plants[0]).toMatchObject({ code: 'RW-C', role: 'engineer' });
  });
});

describe('changing a staff e-mail', () => {
  it('moves sign-in and codes to the new address, ends sessions and tells both mailboxes', async () => {
    const { auth } = await admin();
    const staff = await createTestUser({ email: 'old@example.com', passwordHash, fullName: 'Shift Lead' });
    const session = await signIn(app, { email: 'old@example.com', password: PASSWORD });
    const cookie = session.headers['set-cookie'] as unknown as string[];
    // A reset code already in the old mailbox must not survive the change.
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'old@example.com' });
    const resetCode = outbox.at(-1)?.text.match(/code is: (\d{6})/)?.[1];

    const response = await request(app).patch(`/api/v1/users/${staff.id}`).set(auth).send({ email: 'New.Hire@Example.com' });
    expect(response.status).toBe(200);
    expect(response.body.data.email).toBe('new.hire@example.com');

    const notices = outbox.filter((mail) => mail.subject.includes('sign-in e-mail was changed')).map((mail) => mail.to);
    expect(notices.sort()).toEqual(['new.hire@example.com', 'old@example.com']);

    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/login').send({ email: 'old@example.com', password: PASSWORD })).status).toBe(401);
    expect(
      (await request(app).post('/api/v1/auth/forgot-password/verify').send({ email: 'new.hire@example.com', code: resetCode })).status
    ).toBe(400);
    expect((await signIn(app, { email: 'new.hire@example.com', password: PASSWORD })).status).toBe(200);
    expect(outbox.at(-1)?.to).toBe('new.hire@example.com');

    const audit = await pool.query("SELECT metadata FROM audit_logs WHERE action = 'user.email_changed'");
    expect(audit.rows[0].metadata).toMatchObject({ from: 'old@example.com', to: 'new.hire@example.com' });
  });

  it('voids a sign-in code that was sent to the old address', async () => {
    const { auth } = await admin();
    const staff = await createTestUser({ email: 'old@example.com', passwordHash });
    const start = await request(app).post('/api/v1/auth/login').send({ email: 'old@example.com', password: PASSWORD });
    const code = outbox.at(-1)?.text.match(/code is: (\d{6})/)?.[1];
    await request(app).patch(`/api/v1/users/${staff.id}`).set(auth).send({ email: 'new@example.com' });
    const verify = await request(app).post('/api/v1/auth/login/verify').send({ challengeId: start.body.data.challengeId, code });
    expect(verify.status).toBe(401);
  });

  it('rejects an address in use or malformed, and leaves an unchanged one alone', async () => {
    const { user, auth } = await admin();
    const staff = await createTestUser({ email: 'staff@example.com', passwordHash });
    const url = `/api/v1/users/${staff.id}`;
    expect((await request(app).patch(url).set(auth).send({ email: user.email.toUpperCase() })).status).toBe(409);
    expect((await request(app).patch(url).set(auth).send({ email: 'not-an-address' })).status).toBe(422);
    expect((await request(app).patch(url).set(auth).send({ email: 'staff@example.com', fullName: 'Renamed' })).status).toBe(200);
    expect(outbox).toHaveLength(0);
  });

  it('is refused for plant managers', async () => {
    const manager = await createTestUser({ email: 'mgr@example.com', passwordHash });
    const token = await signAccessToken({ subject: manager.id, email: manager.email, role: 'user' });
    const auth = { authorization: `Bearer ${token}` };
    expect((await request(app).patch(`/api/v1/users/${manager.id}`).set(auth).send({ email: 'x@example.com' })).status).toBe(403);
    expect(
      (await request(app).post('/api/v1/users/me/email').set(auth).send({ newEmail: 'x@example.com', currentPassword: PASSWORD })).status
    ).toBe(403);
  });
});

describe('changing your own e-mail', () => {
  const start = (auth: Record<string, string>, newEmail = 'owner@example.org', currentPassword = PASSWORD) =>
    request(app).post('/api/v1/users/me/email').set(auth).send({ newEmail, currentPassword });
  const confirm = (auth: Record<string, string>, body: { challengeId: string; code: string | undefined }) =>
    request(app).post('/api/v1/users/me/email/verify').set(auth).send(body);
  const mailedCode = () => outbox.at(-1)?.text.match(/address is: (\d{6})/)?.[1];

  it('changes only after the code sent to the new address is entered', async () => {
    const { user, auth } = await admin();
    expect((await request(app).patch(`/api/v1/users/${user.id}`).set(auth).send({ email: 'owner@example.org' })).status).toBe(409);

    const challenge = await start(auth);
    expect(challenge.status).toBe(200);
    expect(outbox.at(-1)?.to).toBe('owner@example.org');
    expect(JSON.stringify(challenge.body)).not.toContain(mailedCode());
    const before = await pool.query('SELECT email FROM users WHERE id = $1', [user.id]);
    expect(before.rows[0].email).toBe('admin@example.com');

    const done = await confirm(auth, { challengeId: challenge.body.data.challengeId, code: mailedCode() });
    expect(done.status).toBe(200);
    expect(done.body.data.email).toBe('owner@example.org');
    expect((await signIn(app, { email: 'owner@example.org', password: PASSWORD })).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/login').send({ email: 'admin@example.com', password: PASSWORD })).status).toBe(401);
  });

  it('needs the current password and a free address', async () => {
    const { auth } = await admin();
    await createTestUser({ email: 'taken@example.com', passwordHash });
    expect((await start(auth, 'owner@example.org', 'WrongPassword123')).status).toBe(400);
    expect((await start(auth, 'taken@example.com')).status).toBe(409);
    expect((await start(auth, 'admin@example.com')).status).toBe(409);
    expect(outbox).toHaveLength(0);
  });

  it('stops accepting the code after five wrong attempts', async () => {
    const { auth } = await admin();
    const challengeId = (await start(auth)).body.data.challengeId as string;
    const code = mailedCode();
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i += 1) expect((await confirm(auth, { challengeId, code: wrong })).status).toBe(400);
    expect((await confirm(auth, { challengeId, code })).status).toBe(400);
  });

  it('refuses an expired code and an address taken in the meantime', async () => {
    const { auth } = await admin();
    let challengeId = (await start(auth)).body.data.challengeId as string;
    await pool.query("UPDATE email_change_requests SET expires_at = now() - interval '1 second'");
    expect((await confirm(auth, { challengeId, code: mailedCode() })).status).toBe(400);

    challengeId = (await start(auth)).body.data.challengeId as string;
    await createTestUser({ email: 'owner@example.org', passwordHash });
    expect((await confirm(auth, { challengeId, code: mailedCode() })).status).toBe(409);
  });
});
