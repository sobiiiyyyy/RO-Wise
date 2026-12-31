import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { hashPassword } from '../src/utils/password.ts';
import { signAccessToken } from '../src/utils/tokens.ts';
import { addMembership, createTestPlant, createTestUser, pool, resetOperationalData } from './helpers/db.ts';

const app = createApp();
const BASE = '/api/v1/plants';
// secrets-allow: fixed test fixture, not a credential — the database is ro_wise_test
const PASSWORD = 'CorrectHorse9Battery';

let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  await resetOperationalData();
});

async function tokenFor(userId: string, email: string, role: 'user' | 'super_admin' = 'user') {
  return signAccessToken({ subject: userId, email, role });
}

async function makeUser(email: string, role: 'user' | 'super_admin' = 'user') {
  return createTestUser({ email, passwordHash, role });
}

/** A plant with `manager` as its plant_manager. */
async function makePlant(code: string, name: string, manager: { id: string; email: string }) {
  const plantId = await createTestPlant(code, name);
  await addMembership(plantId, manager.id, 'plant_manager');
  return plantId;
}

it('uses the membership at the plant being edited', async () => {
  const user = await makeUser('mixed@example.com');
  await makePlant('MANAGED', 'Managed plant', user);
  const viewed = await createTestPlant('VIEWED', 'Viewed plant');
  await addMembership(viewed, user.id, 'viewer');
  const token = await tokenFor(user.id, user.email);
  const response = await request(app).patch(BASE + '/' + viewed).set('authorization', 'Bearer ' + token).send({ name: 'New name' });
  expect(response.status).toBe(403);
});

describe('GET /plants — scope', () => {
  it('returns only the plants a normal user is a member of', async () => {
    const manager = await makeUser('manager@example.com');
    const outsider = await makeUser('outsider@example.com');
    await makePlant('AAA-01', 'Plant Alpha', manager);
    await makePlant('BBB-02', 'Plant Beta', outsider);

    const response = await request(app)
      .get(BASE)
      .set('authorization', `Bearer ${await tokenFor(manager.id, manager.email)}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].code).toBe('AAA-01');
    expect(response.body.data[0].myRole).toBe('plant_manager');
  });

  it('returns every plant to a super administrator', async () => {
    const admin = await makeUser('admin@example.com', 'super_admin');
    const manager = await makeUser('manager@example.com');
    await makePlant('AAA-01', 'Plant Alpha', manager);
    await makePlant('BBB-02', 'Plant Beta', manager);

    const response = await request(app)
      .get(BASE)
      .set('authorization', `Bearer ${await tokenFor(admin.id, admin.email, 'super_admin')}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);
  });

  it('returns an empty list — not a 403 — for a user with no plant assignments', async () => {
    const nobody = await makeUser('nobody@example.com');
    const manager = await makeUser('manager@example.com');
    await makePlant('AAA-01', 'Plant Alpha', manager);

    const response = await request(app)
      .get(BASE)
      .set('authorization', `Bearer ${await tokenFor(nobody.id, nobody.email)}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.meta.total).toBe(0);
  });

  it('filters by search term within scope', async () => {
    const manager = await makeUser('manager@example.com');
    await makePlant('RW-KHI-01', 'Karachi Industrial', manager);
    await makePlant('RW-SIT-02', 'SITE Textile', manager);

    const response = await request(app)
      .get(`${BASE}?search=KHI`)
      .set('authorization', `Bearer ${await tokenFor(manager.id, manager.email)}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    // The code is part of the search surface, not just the name.
    expect(response.body.data[0].code).toBe('RW-KHI-01');
  });
});

describe('plant detail — cross-plant access (IDOR)', () => {
  it('answers 404 — not 403 — for a plant outside the caller’s scope', async () => {
    const manager = await makeUser('manager@example.com');
    const other = await makeUser('other@example.com');
    await makePlant('AAA-01', 'Plant Alpha', manager);
    const foreignPlantId = await makePlant('BBB-02', 'Plant Beta', other);

    const response = await request(app)
      .get(`${BASE}/${foreignPlantId}`)
      .set('authorization', `Bearer ${await tokenFor(manager.id, manager.email)}`);

    // 404 avoids confirming that a plant the caller cannot see exists at all.
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('refuses to update a foreign plant', async () => {
    const manager = await makeUser('manager@example.com');
    const other = await makeUser('other@example.com');
    await makePlant('AAA-01', 'Plant Alpha', manager);
    const foreignPlantId = await makePlant('BBB-02', 'Plant Beta', other);

    const response = await request(app)
      .patch(`${BASE}/${foreignPlantId}`)
      .set('authorization', `Bearer ${await tokenFor(manager.id, manager.email)}`)
      .send({ name: 'Hijacked' });

    expect(response.status).toBe(404);
  });

  it('refuses to read the member list of a foreign plant', async () => {
    const manager = await makeUser('manager@example.com');
    const other = await makeUser('other@example.com');
    await makePlant('AAA-01', 'Plant Alpha', manager);
    const foreignPlantId = await makePlant('BBB-02', 'Plant Beta', other);

    const response = await request(app)
      .get(`${BASE}/${foreignPlantId}/members`)
      .set('authorization', `Bearer ${await tokenFor(manager.id, manager.email)}`);

    expect(response.status).toBe(404);
  });
});

describe('POST /plants', () => {
  it('creates a plant and makes the creator its manager', async () => {
    const admin = await makeUser('admin@example.com', 'super_admin');

    const response = await request(app)
      .post(BASE)
      .set('authorization', `Bearer ${await tokenFor(admin.id, admin.email, 'super_admin')}`)
      .send({
        code: 'RW-NEW-01',
        name: 'New Treatment Plant',
        feedSource: 'surface',
        designCapacityM3h: 40,
        designRecoveryPct: 70,
        stages: 2,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.code).toBe('RW-NEW-01');
    expect(response.body.data.myRole).toBe('plant_manager');
    expect(response.body.data.memberCount).toBe(1);

    const audit = await pool.query(
      "SELECT action FROM audit_logs WHERE action = 'plant.created' AND entity_id = $1",
      [response.body.data.id]
    );
    expect(audit.rowCount).toBe(1);
  });

  it('forbids an operator from creating a plant', async () => {
    const operator = await makeUser('operator@example.com');
    const plantId = await createTestPlant('AAA-01', 'Plant Alpha');
    await addMembership(plantId, operator.id, 'operator');

    const response = await request(app)
      .post(BASE)
      .set('authorization', `Bearer ${await tokenFor(operator.id, operator.email)}`)
      .send({ code: 'RW-X-01', name: 'Nope' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects a duplicate plant code', async () => {
    const admin = await makeUser('admin@example.com', 'super_admin');
    const token = await tokenFor(admin.id, admin.email, 'super_admin');

    await request(app).post(BASE).set('authorization', `Bearer ${token}`).send({
      code: 'RW-DUP-01',
      name: 'First',
    });

    const second = await request(app)
      .post(BASE)
      .set('authorization', `Bearer ${token}`)
      .send({ code: 'RW-DUP-01', name: 'Second' });

    expect(second.status).toBe(409);
  });

  it('validates implausible engineering values', async () => {
    const admin = await makeUser('admin@example.com', 'super_admin');

    const response = await request(app)
      .post(BASE)
      .set('authorization', `Bearer ${await tokenFor(admin.id, admin.email, 'super_admin')}`)
      .send({ code: 'RW-BAD-01', name: 'Bad Plant', designRecoveryPct: 150 });

    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('rejects a malformed code', async () => {
    const admin = await makeUser('admin@example.com', 'super_admin');

    const response = await request(app)
      .post(BASE)
      .set('authorization', `Bearer ${await tokenFor(admin.id, admin.email, 'super_admin')}`)
      .send({ code: 'bad code!', name: 'Bad Plant' });

    expect(response.status).toBe(422);
  });
});

describe('PATCH /plants/:id', () => {
  it('lets a plant manager update their own plant', async () => {
    const manager = await makeUser('manager@example.com');
    const plantId = await makePlant('AAA-01', 'Plant Alpha', manager);

    const response = await request(app)
      .patch(`${BASE}/${plantId}`)
      .set('authorization', `Bearer ${await tokenFor(manager.id, manager.email)}`)
      .send({ name: 'Renamed Plant', designCapacityM3h: 55 });

    expect(response.status).toBe(200);
    expect(response.body.data.name).toBe('Renamed Plant');
    expect(response.body.data.designCapacityM3h).toBe(55);
  });

  it('refuses a status change from a plant manager', async () => {
    const manager = await makeUser('manager@example.com');
    const plantId = await makePlant('AAA-01', 'Plant Alpha', manager);

    const response = await request(app)
      .patch(`${BASE}/${plantId}`)
      .set('authorization', `Bearer ${await tokenFor(manager.id, manager.email)}`)
      .send({ status: 'archived' });

    expect(response.status).toBe(403);
  });

  it('refuses an operator', async () => {
    const manager = await makeUser('manager@example.com');
    const operator = await makeUser('operator@example.com');
    const plantId = await makePlant('AAA-01', 'Plant Alpha', manager);
    await addMembership(plantId, operator.id, 'operator');

    const response = await request(app)
      .patch(`${BASE}/${plantId}`)
      .set('authorization', `Bearer ${await tokenFor(operator.id, operator.email)}`)
      .send({ name: 'Nope' });

    expect(response.status).toBe(403);
  });
});

describe('membership', () => {
  it('lets a manager add an existing user', async () => {
    const manager = await makeUser('manager@example.com');
    const engineer = await makeUser('engineer@example.com');
    const plantId = await makePlant('AAA-01', 'Plant Alpha', manager);

    const response = await request(app)
      .post(`${BASE}/${plantId}/members`)
      .set('authorization', `Bearer ${await tokenFor(manager.id, manager.email)}`)
      .send({ userId: engineer.id, role: 'engineer' });

    expect(response.status).toBe(201);
    expect(response.body.data).toHaveLength(2);
    expect(response.body.data.map((m: { role: string }) => m.role).sort()).toEqual([
      'engineer',
      'plant_manager',
    ]);
  });

  it('rejects adding the same user twice', async () => {
    const manager = await makeUser('manager@example.com');
    const engineer = await makeUser('engineer@example.com');
    const plantId = await makePlant('AAA-01', 'Plant Alpha', manager);
    const token = await tokenFor(manager.id, manager.email);

    await request(app)
      .post(`${BASE}/${plantId}/members`)
      .set('authorization', `Bearer ${token}`)
      .send({ userId: engineer.id, role: 'engineer' });

    const again = await request(app)
      .post(`${BASE}/${plantId}/members`)
      .set('authorization', `Bearer ${token}`)
      .send({ userId: engineer.id, role: 'operator' });

    expect(again.status).toBe(409);
  });

  it('rejects a user id that does not exist', async () => {
    const manager = await makeUser('manager@example.com');
    const plantId = await makePlant('AAA-01', 'Plant Alpha', manager);

    const response = await request(app)
      .post(`${BASE}/${plantId}/members`)
      .set('authorization', `Bearer ${await tokenFor(manager.id, manager.email)}`)
      .send({ userId: '99999999-9999-4999-8999-999999999999', role: 'viewer' });

    expect(response.status).toBe(404);
  });

  /** The safeguard that stops a plant being orphaned by an accidental removal. */
  it('refuses to remove the last plant manager', async () => {
    const manager = await makeUser('manager@example.com');
    const plantId = await makePlant('AAA-01', 'Plant Alpha', manager);

    const response = await request(app)
      .delete(`${BASE}/${plantId}/members/${manager.id}`)
      .set('authorization', `Bearer ${await tokenFor(manager.id, manager.email)}`);

    expect(response.status).toBe(409);
    expect(response.body.error.message).toMatch(/at least one plant manager/i);
  });

  it('refuses to demote the last plant manager', async () => {
    const manager = await makeUser('manager@example.com');
    const plantId = await makePlant('AAA-01', 'Plant Alpha', manager);

    const response = await request(app)
      .patch(`${BASE}/${plantId}/members/${manager.id}`)
      .set('authorization', `Bearer ${await tokenFor(manager.id, manager.email)}`)
      .send({ role: 'viewer' });

    expect(response.status).toBe(409);
  });

  it('allows demoting a manager once a second manager exists', async () => {
    const manager = await makeUser('manager@example.com');
    const second = await makeUser('second@example.com');
    const plantId = await makePlant('AAA-01', 'Plant Alpha', manager);
    const token = await tokenFor(manager.id, manager.email);

    await request(app)
      .post(`${BASE}/${plantId}/members`)
      .set('authorization', `Bearer ${token}`)
      .send({ userId: second.id, role: 'plant_manager' });

    const response = await request(app)
      .patch(`${BASE}/${plantId}/members/${manager.id}`)
      .set('authorization', `Bearer ${token}`)
      .send({ role: 'engineer' });

    expect(response.status).toBe(200);
  });
});
