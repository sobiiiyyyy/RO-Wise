import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { hashPassword } from '../src/utils/password.ts';
import { signAccessToken } from '../src/utils/tokens.ts';
import {
  addMembership,
  createTestPlant,
  createTestUser,
  pool,
  resetOperationalData,
} from './helpers/db.ts';

const app = createApp();
const BASE = '/api/v1/water-quality';
// secrets-allow: fixed test fixture, not a credential — the database is ro_wise_test
const PASSWORD = 'CorrectHorse9Battery';

let passwordHash: string;
/** parameter id by code, loaded once from the seeded master. */
let parameters: Map<string, { id: string; unit: string; min: number | null; max: number | null }>;

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);

  const rows = await pool.query<{
    id: string;
    code: string;
    canonical_unit: string;
    min_allowed: number | null;
    max_allowed: number | null;
  }>('SELECT id, code, canonical_unit, min_allowed, max_allowed FROM water_quality_parameters');

  parameters = new Map(
    rows.rows.map((row) => [
      row.code,
      { id: row.id, unit: row.canonical_unit, min: row.min_allowed, max: row.max_allowed },
    ])
  );
});

beforeEach(async () => {
  await resetOperationalData();
});

function param(code: string) {
  const found = parameters.get(code);
  if (!found) throw new Error(`parameter ${code} not seeded`);
  return found;
}

async function tokenFor(userId: string, email: string, role: 'user' | 'super_admin' = 'user') {
  return signAccessToken({ subject: userId, email, role });
}

async function makeUser(email: string, role: 'user' | 'super_admin' = 'user') {
  return createTestUser({ email, passwordHash, role });
}

/** A plant with the given user as operator (may record readings, may not void). */
async function setupPlant(userId: string, code = 'TST-01') {
  const plantId = await createTestPlant(code, `Plant ${code}`);
  await addMembership(plantId, userId, 'operator');
  return plantId;
}

function isoAt(offsetMinutes = 0): string {
  return new Date(Date.now() + offsetMinutes * 60_000).toISOString();
}

function validItems() {
  return [
    { parameterId: param('PH').id, value: 7.4, unit: 'SU' },
    { parameterId: param('TDS').id, value: 1210, unit: 'mg/L' },
    { parameterId: param('COND').id, value: 1850, unit: 'uS/cm' },
  ];
}

describe('GET /water-quality/parameters', () => {
  it('returns the seeded parameter master', async () => {
    const user = await makeUser('op@example.com');
    const response = await request(app)
      .get(`${BASE}/parameters`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`);

    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeGreaterThanOrEqual(17);
    expect(response.body.data[0]).toHaveProperty('canonicalUnit');
  });
});

describe('POST /water-quality/readings — creation', () => {
  it('records a reading with its measurements', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await setupPlant(user.id);

    const response = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`)
      .send({
        plantId,
        samplePoint: 'permeate',
        sampledAt: isoAt(-60),
        status: 'final',
        items: validItems(),
      });

    expect(response.status).toBe(201);
    expect(response.body.data.items).toHaveLength(3);
    expect(response.body.data.status).toBe('final');
    // Every value sits inside its plausibility bounds.
    expect(response.body.data.items.every((item: { withinRange: boolean }) => item.withinRange)).toBe(true);

    const audit = await pool.query(
      "SELECT 1 FROM audit_logs WHERE action = 'reading.created' AND entity_id = $1",
      [response.body.data.id]
    );
    expect(audit.rowCount).toBe(1);
  });

  it('rejects a value above the plausible maximum, naming the parameter', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await setupPlant(user.id);

    const response = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`)
      .send({
        plantId,
        samplePoint: 'raw_feed',
        sampledAt: isoAt(-30),
        items: [{ parameterId: param('PH').id, value: 140, unit: 'SU' }],
      });

    expect(response.status).toBe(422);
    expect(response.body.error.message).toMatch(/invalid/i);
    expect(JSON.stringify(response.body.error.details)).toMatch(/plausible maximum/i);
  });

  it('rejects a value below the plausible minimum', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await setupPlant(user.id);

    const response = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`)
      .send({
        plantId,
        samplePoint: 'raw_feed',
        sampledAt: isoAt(-30),
        items: [{ parameterId: param('COND').id, value: -5, unit: 'uS/cm' }],
      });

    expect(response.status).toBe(422);
  });

  it('rejects a unit that does not match the parameter', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await setupPlant(user.id);

    const response = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`)
      .send({
        plantId,
        samplePoint: 'raw_feed',
        sampledAt: isoAt(-30),
        items: [{ parameterId: param('COND').id, value: 1850, unit: 'mg/L' }],
      });

    expect(response.status).toBe(422);
    expect(JSON.stringify(response.body.error.details)).toMatch(/uS\/cm/);
  });

  it('rejects a timestamp in the future', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await setupPlant(user.id);

    const response = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`)
      .send({
        plantId,
        samplePoint: 'raw_feed',
        sampledAt: isoAt(90),
        items: validItems(),
      });

    expect(response.status).toBe(422);
    expect(response.body.error.message).toMatch(/future/i);
  });

  it('rejects an empty measurement set', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await setupPlant(user.id);

    const response = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`)
      .send({ plantId, samplePoint: 'raw_feed', sampledAt: isoAt(-30), items: [] });

    expect(response.status).toBe(422);
  });

  it('rejects recording the same parameter twice', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await setupPlant(user.id);

    const response = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`)
      .send({
        plantId,
        samplePoint: 'raw_feed',
        sampledAt: isoAt(-30),
        items: [
          { parameterId: param('PH').id, value: 7.2, unit: 'SU' },
          { parameterId: param('PH').id, value: 7.5, unit: 'SU' },
        ],
      });

    expect(response.status).toBe(422);
    expect(JSON.stringify(response.body.error.details)).toMatch(/recorded twice/i);
  });

  it('rejects a duplicate reading for the same plant, point and time', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await setupPlant(user.id);
    const token = await tokenFor(user.id, user.email);
    const payload = {
      plantId,
      samplePoint: 'raw_feed',
      sampledAt: isoAt(-120),
      items: validItems(),
    };

    const first = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${token}`)
      .send(payload);
    expect(first.status).toBe(201);

    const second = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${token}`)
      .send(payload);
    expect(second.status).toBe(409);
  });

  it('rejects an unknown parameter id', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await setupPlant(user.id);

    const response = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`)
      .send({
        plantId,
        samplePoint: 'raw_feed',
        sampledAt: isoAt(-30),
        items: [{ parameterId: '99999999-9999-4999-8999-999999999999', value: 1, unit: 'SU' }],
      });

    expect(response.status).toBe(422);
  });
});

describe('scope', () => {
  it('refuses to record against a plant the caller cannot reach', async () => {
    // The caller must *hold* reading:create (so this is a scope test, not a role
    // test) — membership of one plant, recording against another.
    const outsider = await makeUser('outsider@example.com');
    const owner = await makeUser('owner@example.com');
    await setupPlant(outsider.id, 'OUT-01');
    const foreignPlant = await setupPlant(owner.id, 'FOR-01');

    const response = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${await tokenFor(outsider.id, outsider.email)}`)
      .send({
        plantId: foreignPlant,
        samplePoint: 'raw_feed',
        sampledAt: isoAt(-30),
        items: validItems(),
      });

    expect(response.status).toBe(404);
  });

  it('lists only readings from plants in scope', async () => {
    const mine = await makeUser('mine@example.com');
    const theirs = await makeUser('theirs@example.com');
    const myPlant = await setupPlant(mine.id, 'MINE-1');
    const theirPlant = await setupPlant(theirs.id, 'THEIR-1');

    const myToken = await tokenFor(mine.id, mine.email);

    await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${myToken}`)
      .send({ plantId: myPlant, samplePoint: 'raw_feed', sampledAt: isoAt(-60), items: validItems() });

    await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${await tokenFor(theirs.id, theirs.email)}`)
      .send({ plantId: theirPlant, samplePoint: 'raw_feed', sampledAt: isoAt(-60), items: validItems() });

    const list = await request(app).get(`${BASE}/readings`).set('authorization', `Bearer ${myToken}`);

    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].plantCode).toBe('MINE-1');
  });

  it('answers 404 when reading another plant’s record by id', async () => {
    const mine = await makeUser('mine@example.com');
    const theirs = await makeUser('theirs@example.com');
    await setupPlant(mine.id, 'MINE-1');
    const theirPlant = await setupPlant(theirs.id, 'THEIR-1');

    const created = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${await tokenFor(theirs.id, theirs.email)}`)
      .send({ plantId: theirPlant, samplePoint: 'raw_feed', sampledAt: isoAt(-60), items: validItems() });

    const response = await request(app)
      .get(`${BASE}/readings/${created.body.data.id}`)
      .set('authorization', `Bearer ${await tokenFor(mine.id, mine.email)}`);

    expect(response.status).toBe(404);
  });
});

describe('immutability and correction', () => {
  async function createFinalReading() {
    const user = await makeUser('op@example.com');
    const plantId = await setupPlant(user.id);
    const token = await tokenFor(user.id, user.email);

    const created = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${token}`)
      .send({
        plantId,
        samplePoint: 'permeate',
        sampledAt: isoAt(-90),
        status: 'final',
        items: validItems(),
      });

    return { user, token, readingId: created.body.data.id as string };
  }

  it('refuses to edit a final reading', async () => {
    const { token, readingId } = await createFinalReading();

    const response = await request(app)
      .patch(`${BASE}/readings/${readingId}`)
      .set('authorization', `Bearer ${token}`)
      .send({ notes: 'trying to change history' });

    expect(response.status).toBe(409);
    expect(response.body.error.message).toMatch(/void it/i);
  });

  it('allows editing a draft', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await setupPlant(user.id);
    const token = await tokenFor(user.id, user.email);

    const created = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${token}`)
      .send({
        plantId,
        samplePoint: 'raw_feed',
        sampledAt: isoAt(-90),
        status: 'draft',
        items: validItems(),
      });

    const updated = await request(app)
      .patch(`${BASE}/readings/${created.body.data.id}`)
      .set('authorization', `Bearer ${token}`)
      .send({ notes: 'Corrected turbidity entry' });

    expect(updated.status).toBe(200);
    expect(updated.body.data.notes).toBe('Corrected turbidity entry');
    const url = BASE + '/readings/' + created.body.data.id;
    const finalize = await request(app).patch(url).set('authorization', 'Bearer ' + token).send({ status: 'final' });
    expect(finalize.body.data.status).toBe('final');
    expect((await request(app).patch(url).set('authorization', 'Bearer ' + token).send({ notes: 'late edit' })).status).toBe(409);
  });

  it('voids a final reading with a reason and keeps the record', async () => {
    const user = await makeUser('manager@example.com');
    const plantId = await createTestPlant('TST-02', 'Plant TST-02');
    await addMembership(plantId, user.id, 'plant_manager');
    const token = await tokenFor(user.id, user.email);

    const created = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${token}`)
      .send({
        plantId,
        samplePoint: 'permeate',
        sampledAt: isoAt(-90),
        status: 'final',
        items: validItems(),
      });

    const voided = await request(app)
      .post(`${BASE}/readings/${created.body.data.id}/void`)
      .set('authorization', `Bearer ${token}`)
      .send({ reason: 'Sample container contaminated during collection' });

    expect(voided.status).toBe(200);
    expect(voided.body.data.status).toBe('void');
    expect(voided.body.data.voidReason).toMatch(/contaminated/);
    // The record still exists: voiding is not deletion.
    expect(voided.body.data.items).toHaveLength(3);

    const again = await request(app)
      .post(`${BASE}/readings/${created.body.data.id}/void`)
      .set('authorization', `Bearer ${token}`)
      .send({ reason: 'Second attempt to void' });
    expect(again.status).toBe(409);
  });

  it('rejects a void with no meaningful reason', async () => {
    const user = await makeUser('manager@example.com');
    const plantId = await createTestPlant('TST-03', 'Plant TST-03');
    await addMembership(plantId, user.id, 'plant_manager');
    const token = await tokenFor(user.id, user.email);

    const created = await request(app)
      .post(`${BASE}/readings`)
      .set('authorization', `Bearer ${token}`)
      .send({
        plantId,
        samplePoint: 'permeate',
        sampledAt: isoAt(-90),
        items: validItems(),
      });

    const response = await request(app)
      .post(`${BASE}/readings/${created.body.data.id}/void`)
      .set('authorization', `Bearer ${token}`)
      .send({ reason: 'x' });

    expect(response.status).toBe(422);
  });

  it('forbids an operator from voiding a reading', async () => {
    const { token, readingId } = await createFinalReading();

    const response = await request(app)
      .post(`${BASE}/readings/${readingId}/void`)
      .set('authorization', `Bearer ${token}`)
      .send({ reason: 'Operator trying to void' });

    expect(response.status).toBe(403);
  });
});
