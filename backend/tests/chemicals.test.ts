import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { hashPassword } from '../src/utils/password.ts';
import { signAccessToken } from '../src/utils/tokens.ts';
import { addMembership, createTestPlant, createTestUser, pool, resetOperationalData } from './helpers/db.ts';

const app = createApp();
// secrets-allow: fixed test fixture, not a credential — the database is ro_wise_test
const PASSWORD = 'CorrectHorse9Battery';
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  await resetOperationalData();
});

type Role = 'plant_manager' | 'engineer' | 'operator' | 'viewer';

async function member(role: Role, email: string, plantId?: string) {
  const user = await createTestUser({ email, passwordHash });
  const plant = plantId ?? (await createTestPlant(`P-${email.slice(0, 6)}`, 'Plant'));
  await addMembership(plant, user.id, role);
  const token = await signAccessToken({ subject: user.id, email, role: 'user' });
  return { user, plantId: plant, auth: { authorization: `Bearer ${token}` } };
}

const ANTISCALANT = {
  code: 'AS-TEST',
  name: 'Test antiscalant',
  category: 'antiscalant',
  manufacturer: 'Acme',
  productStrengthPct: 50,
  densityKgL: 1.27,
  doseMinMgL: 2,
  doseMaxMgL: 5,
};

describe('chemical master data', () => {
  it('lets an engineer create, read, update and deactivate a chemical', async () => {
    const { auth } = await member('engineer', 'eng@example.com');

    const created = await request(app).post('/api/v1/chemicals').set(auth).send(ANTISCALANT);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ code: 'AS-TEST', productStrengthPct: 50, isActive: true });
    const id = created.body.data.id as string;

    const list = await request(app).get('/api/v1/chemicals?search=antiscalant').set(auth);
    expect(list.status).toBe(200);
    expect(list.body.meta.total).toBe(1);

    const updated = await request(app).patch(`/api/v1/chemicals/${id}`).set(auth).send({ densityKgL: 1.3 });
    expect(updated.status).toBe(200);
    expect(updated.body.data.densityKgL).toBe(1.3);

    const removed = await request(app).delete(`/api/v1/chemicals/${id}`).set(auth);
    expect(removed.status).toBe(200);
    expect(removed.body.data.isActive).toBe(false);

    const active = await request(app).get('/api/v1/chemicals').set(auth);
    expect(active.body.meta.total).toBe(0);
    const all = await request(app).get('/api/v1/chemicals?includeInactive=true').set(auth);
    expect(all.body.meta.total).toBe(1);

    const audit = await pool.query("SELECT action FROM audit_logs WHERE entity_type = 'chemical' ORDER BY id");
    expect(audit.rows.map((row) => row.action)).toEqual([
      'chemical.created',
      'chemical.updated',
      'chemical.deactivated',
    ]);
  });

  it('forbids an operator from changing master data but allows reading it', async () => {
    const { auth } = await member('operator', 'op@example.com');
    expect((await request(app).post('/api/v1/chemicals').set(auth).send(ANTISCALANT)).status).toBe(403);
    expect((await request(app).get('/api/v1/chemicals').set(auth)).status).toBe(200);
  });

  it('validates strength, density and dose range', async () => {
    const { auth } = await member('engineer', 'eng@example.com');
    const bad = await request(app)
      .post('/api/v1/chemicals')
      .set(auth)
      .send({ ...ANTISCALANT, productStrengthPct: 150, densityKgL: 9, doseMinMgL: 10, doseMaxMgL: 5 });
    expect(bad.status).toBe(422);
    const paths = bad.body.error.details.map((detail: { path: string }) => detail.path);
    expect(paths).toEqual(expect.arrayContaining(['productStrengthPct', 'densityKgL']));
  });

  it('rejects a duplicate code with 409', async () => {
    const { auth } = await member('engineer', 'eng@example.com');
    await request(app).post('/api/v1/chemicals').set(auth).send(ANTISCALANT);
    const again = await request(app).post('/api/v1/chemicals').set(auth).send(ANTISCALANT);
    expect(again.status).toBe(409);
  });

  it('checks a partial dose update against the stored range', async () => {
    const { auth } = await member('engineer', 'eng@example.com');
    const created = await request(app).post('/api/v1/chemicals').set(auth).send(ANTISCALANT);
    const response = await request(app)
      .patch(`/api/v1/chemicals/${created.body.data.id}`)
      .set(auth)
      .send({ doseMinMgL: 8 });
    expect(response.status).toBe(422);
  });
});

describe('plant inventory', () => {
  async function setup() {
    const manager = await member('plant_manager', 'mgr@example.com');
    const operator = await member('operator', 'op@example.com', manager.plantId);
    const viewer = await member('viewer', 'view@example.com', manager.plantId);
    const engineer = await member('engineer', 'eng@example.com', manager.plantId);
    const chemical = await request(app).post('/api/v1/chemicals').set(engineer.auth).send(ANTISCALANT);
    const chemicalId = chemical.body.data.id as string;
    const base = `/api/v1/plants/${manager.plantId}/inventory`;
    return { manager, operator, viewer, chemicalId, base };
  }

  it('tracks a balance from receipts and consumption', async () => {
    const { manager, operator, chemicalId, base } = await setup();

    const added = await request(app).post(base).set(manager.auth).send({ chemicalId, unit: 'kg', reorderLevel: 50 });
    expect(added.status).toBe(201);
    expect(added.body.data).toMatchObject({ balance: 0, belowReorder: true });

    const receipt = await request(app)
      .post(`${base}/transactions`)
      .set(operator.auth)
      .send({ chemicalId, type: 'receipt', quantity: 200, batchNumber: 'B-1', supplier: 'Acme', unitCost: 2.5 });
    expect(receipt.status).toBe(201);
    expect(receipt.body.data).toMatchObject({ type: 'receipt', quantity: 200, unit: 'kg' });

    const used = await request(app)
      .post(`${base}/transactions`)
      .set(operator.auth)
      .send({ chemicalId, type: 'consumption', quantity: 30 });
    expect(used.status).toBe(201);
    expect(used.body.data.quantity).toBe(-30);

    const stock = await request(app).get(base).set(operator.auth);
    expect(stock.status).toBe(200);
    expect(stock.body.data[0]).toMatchObject({ balance: 170, belowReorder: false, avgDailyConsumption: 1 });

    const ledger = await request(app).get(`${base}/transactions`).set(operator.auth);
    expect(ledger.body.meta.total).toBe(2);
  });

  it('refuses consumption beyond the balance', async () => {
    const { manager, operator, chemicalId, base } = await setup();
    await request(app).post(base).set(manager.auth).send({ chemicalId, unit: 'kg' });
    await request(app).post(`${base}/transactions`).set(operator.auth).send({ chemicalId, type: 'receipt', quantity: 10 });

    const over = await request(app)
      .post(`${base}/transactions`)
      .set(operator.auth)
      .send({ chemicalId, type: 'consumption', quantity: 11 });
    expect(over.status).toBe(409);
    expect(over.body.error.message).toMatch(/Insufficient stock/);
  });

  it('records a repeated save once, and refuses to reuse its id for something else', async () => {
    const { manager, operator, chemicalId, base } = await setup();
    await request(app).post(base).set(manager.auth).send({ chemicalId, unit: 'kg' });
    const movement = { id: '66666666-6666-4666-8666-666666666666', chemicalId, type: 'receipt', quantity: 25, notes: 'Drum 4' };
    const post = (body: object, auth = operator.auth) => request(app).post(`${base}/transactions`).set(auth).send(body);

    // The same save sent five times at once, then again later: a dropped reply or a double tap.
    const together = await Promise.all(Array.from({ length: 5 }, () => post(movement)));
    const later = await post(movement);
    expect([...together, later].map((response) => response.status)).toEqual([201, 201, 201, 201, 201, 201]);
    expect(new Set([...together, later].map((response) => response.body.data.id)).size).toBe(1);

    const changed = await post({ ...movement, quantity: 30 });
    expect(changed.status).toBe(409);
    expect(changed.body.error.message).toMatch(/already saved/i);
    expect((await post(movement, manager.auth)).status).toBe(409);

    // Using up the stock must not turn a late repeat of that same save into an error.
    const use = { id: '77777777-7777-4777-8777-777777777777', chemicalId, type: 'consumption', quantity: 25 };
    expect((await post(use)).status).toBe(201);
    expect((await post(use)).status).toBe(201);

    const stock = await request(app).get(base).set(operator.auth);
    expect(stock.body.data[0].balance).toBe(0);
    const ledger = await request(app).get(`${base}/transactions`).set(operator.auth);
    expect(ledger.body.meta.total).toBe(2);
  });

  it('reserves adjustments and stock settings for managers', async () => {
    const { manager, operator, viewer, chemicalId, base } = await setup();
    expect((await request(app).post(base).set(operator.auth).send({ chemicalId })).status).toBe(403);
    await request(app).post(base).set(manager.auth).send({ chemicalId });

    const adjust = { chemicalId, type: 'adjustment', quantity: 5, notes: 'Stock take' };
    expect((await request(app).post(`${base}/transactions`).set(operator.auth).send(adjust)).status).toBe(403);
    expect((await request(app).post(`${base}/transactions`).set(manager.auth).send(adjust)).status).toBe(201);

    const receipt = { chemicalId, type: 'receipt', quantity: 5 };
    expect((await request(app).post(`${base}/transactions`).set(viewer.auth).send(receipt)).status).toBe(403);
    expect((await request(app).get(base).set(viewer.auth)).status).toBe(200);

    const reorder = await request(app).patch(`${base}/${chemicalId}`).set(manager.auth).send({ reorderLevel: 3 });
    expect(reorder.status).toBe(200);
    expect(reorder.body.data.reorderLevel).toBe(3);
  });

  it('rejects a transaction for a chemical the plant does not stock', async () => {
    const { operator, chemicalId, base } = await setup();
    const response = await request(app)
      .post(`${base}/transactions`)
      .set(operator.auth)
      .send({ chemicalId, type: 'receipt', quantity: 5 });
    expect(response.status).toBe(404);
  });

  it('hides another plant’s inventory behind a 404', async () => {
    const { base } = await setup();
    const outsider = await member('plant_manager', 'other@example.com');
    expect((await request(app).get(base).set(outsider.auth)).status).toBe(404);
  });

  it('feeds the dashboard stock summary', async () => {
    const { manager, chemicalId, base } = await setup();
    await request(app).post(base).set(manager.auth).send({ chemicalId, reorderLevel: 10 });
    const summary = await request(app)
      .get(`/api/v1/dashboard/summary?plantId=${manager.plantId}`)
      .set(manager.auth);
    expect(summary.status).toBe(200);
    expect(summary.body.data.inventory).toEqual({ items: 1, belowReorder: 1 });
  });
});

describe('calculation endpoints', () => {
  it('POST /calculations/ro-performance returns recovery and rejection', async () => {
    const { auth } = await member('operator', 'op@example.com');
    const response = await request(app)
      .post('/api/v1/calculations/ro-performance')
      .set(auth)
      .send({ feedFlowM3h: 100, permeateFlowM3h: 75, feedTdsMgL: 2000, permeateTdsMgL: 40 });
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ recoveryPct: 75, saltRejectionPct: 98 });
  });

  it('rejects permeate flow above feed flow with a field error', async () => {
    const { auth } = await member('operator', 'op@example.com');
    const response = await request(app)
      .post('/api/v1/calculations/ro-performance')
      .set(auth)
      .send({ feedFlowM3h: 10, permeateFlowM3h: 20 });
    expect(response.status).toBe(422);
    expect(response.body.error.details[0].path).toBe('permeateFlowM3h');
  });

  it('POST /calculations/dosing uses master data and warns outside the supplier range', async () => {
    const engineer = await member('engineer', 'eng@example.com');
    const chemical = await request(app).post('/api/v1/chemicals').set(engineer.auth).send(ANTISCALANT);

    const response = await request(app)
      .post('/api/v1/calculations/dosing')
      .set(engineer.auth)
      .send({ chemicalId: chemical.body.data.id, flowM3h: 100, doseMgL: 8 });
    expect(response.status).toBe(200);
    expect(response.body.data.input).toMatchObject({ productStrengthPct: 50, densityKgL: 1.27 });
    expect(response.body.data.result.productKgPerHour).toBe(0.8);
    expect(response.body.data.warnings[0]).toMatch(/above the supplier range/);
  });

  it('requires strength and density when no chemical is chosen', async () => {
    const { auth } = await member('operator', 'op@example.com');
    const response = await request(app)
      .post('/api/v1/calculations/dosing')
      .set(auth)
      .send({ flowM3h: 100, doseMgL: 3 });
    expect(response.status).toBe(422);
  });

  it('denies calculations to a viewer', async () => {
    const { auth } = await member('viewer', 'view@example.com');
    const response = await request(app)
      .post('/api/v1/calculations/ro-performance')
      .set(auth)
      .send({ feedFlowM3h: 100, permeateFlowM3h: 75 });
    expect(response.status).toBe(403);
  });
});

describe('GET /plants/:plantId/inventory/consumption', () => {
  it('returns a zero-filled daily series per stocked chemical', async () => {
    const manager = await member('plant_manager', 'mgr2@example.com');
    const engineer = await member('engineer', 'eng2@example.com', manager.plantId);
    const chemical = await request(app).post('/api/v1/chemicals').set(engineer.auth).send(ANTISCALANT);
    const chemicalId = chemical.body.data.id as string;
    const base = `/api/v1/plants/${manager.plantId}/inventory`;
    await request(app).post(base).set(manager.auth).send({ chemicalId });
    await request(app).post(`${base}/transactions`).set(manager.auth).send({ chemicalId, type: 'receipt', quantity: 50 });
    await request(app).post(`${base}/transactions`).set(manager.auth).send({ chemicalId, type: 'consumption', quantity: 4.5 });

    const response = await request(app).get(`${base}/consumption?days=7`).set(manager.auth);
    expect(response.status).toBe(200);
    expect(response.body.data.series).toEqual([expect.objectContaining({ chemicalId, code: 'AS-TEST' })]);
    expect(response.body.data.points).toHaveLength(7);
    expect(response.body.data.points.at(-1).values[chemicalId]).toBe(4.5);
    expect(response.body.data.points[0].values).toEqual({});
  });
});
