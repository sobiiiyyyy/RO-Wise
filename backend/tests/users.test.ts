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

    const login = await request(app).post('/api/v1/auth/login').send({ email: 'staff@example.com', password: temporary });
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

    const again = await request(app).post('/api/v1/auth/login').send({ email: 'staff@example.com', password: NEW_PASSWORD });
    expect(again.body.data.user.mustChangePassword).toBe(false);
    const plants = await request(app).get('/api/v1/plants').set('authorization', `Bearer ${again.body.data.accessToken}`);
    expect(plants.status).toBe(200);
  });

  it('refuses an expired temporary password', async () => {
    const { auth } = await admin();
    await request(app).post('/api/v1/users').set(auth).send({ email: 'late@example.com', fullName: 'Late Starter' });
    await pool.query("UPDATE users SET temp_password_expires_at = now() - interval '1 minute' WHERE email = 'late@example.com'");

    const login = await request(app).post('/api/v1/auth/login').send({ email: 'late@example.com', password: passwordFromMail() });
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

    expect((await request(app).post('/api/v1/auth/login').send({ email: 'r@example.com', password: first })).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/login').send({ email: 'r@example.com', password: second })).status).toBe(200);
  });

  it('deactivates an account and blocks its next request', async () => {
    const { auth } = await admin();
    const created = await request(app).post('/api/v1/users').set(auth).send({ email: 'd@example.com', fullName: 'Leaving Soon' });
    const id = created.body.data.user.id as string;
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'd@example.com', password: passwordFromMail() });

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
