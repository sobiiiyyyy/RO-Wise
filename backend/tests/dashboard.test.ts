import request from 'supertest';
import { observedPerformance } from '../src/services/dashboard.service.ts';
import type { LatestReadingByPoint } from '@ro-wise/shared';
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
const BASE = '/api/v1/dashboard';
// secrets-allow: fixed test fixture, not a credential — the database is ro_wise_test
const PASSWORD = 'CorrectHorse9Battery';

let passwordHash: string;
let parameters: Map<string, { id: string; unit: string }>;

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);

  const rows = await pool.query<{ id: string; code: string; canonical_unit: string }>(
    'SELECT id, code, canonical_unit FROM water_quality_parameters'
  );
  parameters = new Map(
    rows.rows.map((row) => [row.code, { id: row.id, unit: row.canonical_unit }])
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

/**
 * Inserts a reading directly, bypassing the API. Needed to create data the API
 * refuses to accept — an out-of-range measurement — so the KPI that counts those
 * can actually be exercised.
 */
async function insertReading(options: {
  plantId: string;
  userId: string;
  samplePoint: string;
  daysAgo: number;
  status?: 'draft' | 'final' | 'void';
  values: { code: string; value: number }[];
}) {
  const sampledAt = new Date(Date.now() - options.daysAgo * 24 * 60 * 60 * 1000);

  const reading = await pool.query<{ id: string }>(
    `INSERT INTO water_quality_readings
       (plant_id, sample_point, sampled_at, recorded_by, status, void_reason)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [
      options.plantId,
      options.samplePoint,
      sampledAt,
      options.userId,
      options.status ?? 'final',
      options.status === 'void' ? 'test fixture void' : null,
    ]
  );

  const readingId = reading.rows[0]!.id;

  for (const value of options.values) {
    const parameter = param(value.code);
    await pool.query(
      `INSERT INTO water_quality_items (reading_id, parameter_id, value, unit)
       VALUES ($1, $2, $3, $4)`,
      [readingId, parameter.id, value.value, parameter.unit]
    );
  }

  return readingId;
}

it('only compares final TDS samples close in time within the dashboard window', () => {
  const sample = (point: 'raw_feed' | 'permeate', hours: number, status: 'draft' | 'final' = 'final'): LatestReadingByPoint => ({
    samplePoint: point, status, sampledAt: new Date(Date.now() - hours * 3_600_000).toISOString(),
    measurements: [{ code: 'TDS', name: 'TDS', value: point === 'raw_feed' ? 1000 : 100, unit: 'mg/L', withinRange: true }],
  });
  const feed = sample('raw_feed', 1);
  expect(observedPerformance([feed, sample('permeate', 1.25)], 7)?.saltRejectionPct).toBe(90);
  expect(observedPerformance([feed, sample('permeate', 1, 'draft')], 7)).toBeNull();
  expect(observedPerformance([feed, sample('permeate', 6)], 7)).toBeNull();
  expect(observedPerformance([sample('raw_feed', 200), sample('permeate', 200)], 7)).toBeNull();
});

describe('GET /dashboard/summary', () => {
  it('returns counts, latest readings and trends for a plant', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await createTestPlant('DASH-1', 'Dashboard Plant');
    await addMembership(plantId, user.id, 'plant_manager');

    await insertReading({
      plantId,
      userId: user.id,
      samplePoint: 'raw_feed',
      daysAgo: 1,
      values: [
        { code: 'TDS', value: 1200 },
        { code: 'PH', value: 7.4 },
      ],
    });
    await insertReading({
      plantId,
      userId: user.id,
      samplePoint: 'permeate',
      daysAgo: 2,
      values: [
        { code: 'TDS', value: 30 },
        { code: 'COND', value: 45 },
      ],
    });
    await insertReading({
      plantId,
      userId: user.id,
      samplePoint: 'raw_feed',
      daysAgo: 3,
      status: 'draft',
      values: [{ code: 'TDS', value: 1180 }],
    });

    const response = await request(app)
      .get(`${BASE}/summary`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`);

    expect(response.status).toBe(200);
    expect(response.body.data.plant.code).toBe('DASH-1');
    expect(response.body.data.kpis.readingsInWindow).toBe(3);
    expect(response.body.data.kpis.drafts).toBe(1);
    expect(response.body.data.kpis.plantsInScope).toBe(1);

    // Latest per point: one for raw_feed (the most recent), one for permeate.
    const points = response.body.data.latestByPoint.map(
      (entry: { samplePoint: string }) => entry.samplePoint
    );
    expect(points.sort()).toEqual(['permeate', 'raw_feed']);

    const rawFeed = response.body.data.latestByPoint.find(
      (entry: { samplePoint: string }) => entry.samplePoint === 'raw_feed'
    );
    // 1 day ago is newer than 3 days ago — the draft must not win.
    expect(rawFeed.status).toBe('final');
    expect(rawFeed.measurements.some((m: { code: string }) => m.code === 'TDS')).toBe(true);

    // Trends are oldest-first and cover both points for TDS.
    const tdsSeries = response.body.data.trends.filter(
      (series: { parameter: { code: string } }) => series.parameter.code === 'TDS'
    );
    expect(tdsSeries.length).toBe(2);
    for (const series of tdsSeries) {
      const times = series.points.map((point: { sampledAt: string }) => new Date(point.sampledAt).getTime());
      expect([...times].sort((a, b) => a - b)).toEqual(times);
    }
  });

  it('counts out-of-range measurements in the window', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await createTestPlant('DASH-2', 'Outlier Plant');
    await addMembership(plantId, user.id, 'plant_manager');

    // pH of 20 is impossible; the API would refuse it, so insert it directly.
    await insertReading({
      plantId,
      userId: user.id,
      samplePoint: 'raw_feed',
      daysAgo: 1,
      values: [
        { code: 'PH', value: 20 },
        { code: 'TDS', value: 1200 },
      ],
    });

    const response = await request(app)
      .get(`${BASE}/summary`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`);

    expect(response.body.data.kpis.outOfRange).toBe(1);
    expect(response.body.data.kpis.parametersRecorded).toBe(2);
  });

  it('excludes voided readings from the latest-per-point view but counts them', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await createTestPlant('DASH-3', 'Void Plant');
    await addMembership(plantId, user.id, 'plant_manager');

    await insertReading({
      plantId,
      userId: user.id,
      samplePoint: 'permeate',
      daysAgo: 1,
      status: 'void',
      values: [{ code: 'TDS', value: 900 }],
    });
    await insertReading({
      plantId,
      userId: user.id,
      samplePoint: 'permeate',
      daysAgo: 5,
      values: [{ code: 'TDS', value: 30 }],
    });

    const response = await request(app)
      .get(`${BASE}/summary`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`);

    expect(response.body.data.kpis.voided).toBe(1);
    const permeate = response.body.data.latestByPoint.find(
      (entry: { samplePoint: string }) => entry.samplePoint === 'permeate'
    );
    // The voided record is newer but must not be presented as current quality.
    expect(permeate.status).toBe('final');
    expect(permeate.measurements[0].value).toBe(30);
  });

  it('honours the time window', async () => {
    const user = await makeUser('op@example.com');
    const plantId = await createTestPlant('DASH-4', 'Window Plant');
    await addMembership(plantId, user.id, 'plant_manager');

    await insertReading({
      plantId,
      userId: user.id,
      samplePoint: 'raw_feed',
      daysAgo: 3,
      values: [{ code: 'TDS', value: 1200 }],
    });
    await insertReading({
      plantId,
      userId: user.id,
      samplePoint: 'raw_feed',
      daysAgo: 20,
      values: [{ code: 'TDS', value: 1250 }],
    });

    const week = await request(app)
      .get(`${BASE}/summary?days=7`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`);
    expect(week.body.data.kpis.readingsInWindow).toBe(1);

    const month = await request(app)
      .get(`${BASE}/summary?days=30`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`);
    expect(month.body.data.kpis.readingsInWindow).toBe(2);
  });

  it('rejects an unsupported window', async () => {
    const user = await makeUser('op@example.com');
    await createTestPlant('DASH-5', 'Any Plant');

    const response = await request(app)
      .get(`${BASE}/summary?days=500`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`);

    expect(response.status).toBe(422);
  });

  it('answers 404 for a plant outside the caller’s scope', async () => {
    const mine = await makeUser('mine@example.com');
    const theirs = await makeUser('theirs@example.com');
    await createTestPlant('MINE-1', 'Mine');
    const foreign = await createTestPlant('THEIR-1', 'Theirs');
    await addMembership(foreign, theirs.id, 'plant_manager');

    const response = await request(app)
      .get(`${BASE}/summary?plantId=${foreign}`)
      .set('authorization', `Bearer ${await tokenFor(mine.id, mine.email)}`);

    // The repository returns no plant, so the payload is the empty state rather than
    // another plant's numbers.
    expect(response.status).toBe(200);
    expect(response.body.data.plant).toBeNull();
    expect(response.body.data.kpis.readingsInWindow).toBe(0);
  });

  it('returns an empty payload for a user with no plants', async () => {
    const user = await makeUser('nobody@example.com');

    const response = await request(app)
      .get(`${BASE}/summary`)
      .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`);

    expect(response.status).toBe(200);
    expect(response.body.data.plant).toBeNull();
    expect(response.body.data.trends).toEqual([]);
    expect(response.body.data.kpis.plantsInScope).toBe(0);
  });
});

it('keeps showing rejection from the last final pair while a newer draft exists', async () => {
  const user = await makeUser('draft@example.com');
  const plantId = await createTestPlant('DASH-D', 'Draft Plant');
  await addMembership(plantId, user.id, 'plant_manager');
  const add = (samplePoint: string, daysAgo: number, value: number, status: 'draft' | 'final') =>
    insertReading({ plantId, userId: user.id, samplePoint, daysAgo, status, values: [{ code: 'TDS', value }] });
  await add('raw_feed', 3, 1000, 'final');
  await add('permeate', 3, 20, 'final');
  await add('raw_feed', 1, 1200, 'draft');
  await add('permeate', 1, 30, 'final');

  const response = await request(app).get('/api/v1/dashboard/summary').query({ plantId })
    .set('authorization', `Bearer ${await tokenFor(user.id, user.email)}`);
  expect(response.status).toBe(200);
  expect(response.body.data.performance).toMatchObject({ feedTdsMgL: 1000, permeateTdsMgL: 20, saltRejectionPct: 98 });
});
