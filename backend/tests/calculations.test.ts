import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { hashPassword } from '../src/utils/password.ts';
import { signAccessToken } from '../src/utils/tokens.ts';
import { addMembership, createTestPlant, createTestUser, resetOperationalData } from './helpers/db.ts';

const app = createApp();
const BASE = '/api/v1/calculations';
// secrets-allow: fixed test fixture, not a credential — the database is ro_wise_test
const PASSWORD = 'CorrectHorse9Battery';

let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

beforeEach(async () => {
  await resetOperationalData();
});

async function makeOperator(email = 'op@example.com') {
  const user = await createTestUser({ email, passwordHash });
  const plantId = await createTestPlant(`CALC-${email.length}`, 'Calc Plant');
  await addMembership(plantId, user.id, 'operator');
  return { user, token: await signAccessToken({ subject: user.id, email, role: 'user' }) };
}

describe('GET /calculations/units', () => {
  it('returns the registry grouped by category', async () => {
    const { token } = await makeOperator();

    const response = await request(app)
      .get(`${BASE}/units`)
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    const categories = response.body.data.map((category: { key: string }) => category.key);
    expect(categories).toEqual(
      expect.arrayContaining(['pressure', 'flow', 'concentration', 'conductivity', 'temperature'])
    );

    const pressure = response.body.data.find((category: { key: string }) => category.key === 'pressure');
    expect(pressure.baseUnit).toBe('Pa');
    expect(pressure.units.some((unit: { unit: string }) => unit.unit === 'bar')).toBe(true);
  });

  it('requires authentication', async () => {
    const response = await request(app).get(`${BASE}/units`);
    expect(response.status).toBe(401);
  });
});

describe('POST /calculations/convert', () => {
  it('converts bar to psi', async () => {
    const { token } = await makeOperator();

    const response = await request(app)
      .post(`${BASE}/convert`)
      .set('authorization', `Bearer ${token}`)
      .send({ value: 1, from: 'bar', to: 'psi' });

    expect(response.status).toBe(200);
    expect(response.body.data.result).toBeCloseTo(14.503773773, 6);
    expect(response.body.data.category).toBe('pressure');
  });

  it('converts Celsius to Fahrenheit, offset included', async () => {
    const { token } = await makeOperator();

    const response = await request(app)
      .post(`${BASE}/convert`)
      .set('authorization', `Bearer ${token}`)
      .send({ value: 25, from: 'degC', to: 'degF' });

    expect(response.status).toBe(200);
    expect(response.body.data.result).toBeCloseTo(77, 9);
  });

  it('accepts a numeric string from a form', async () => {
    const { token } = await makeOperator();

    const response = await request(app)
      .post(`${BASE}/convert`)
      .set('authorization', `Bearer ${token}`)
      .send({ value: '2.5', from: 'm3/h', to: 'L/min' });

    expect(response.status).toBe(200);
    expect(response.body.data.result).toBeCloseTo(41.6666666667, 6);
  });

  it('rejects an unknown unit with a readable message', async () => {
    const { token } = await makeOperator();

    const response = await request(app)
      .post(`${BASE}/convert`)
      .set('authorization', `Bearer ${token}`)
      .send({ value: 1, from: 'bar', to: 'furlongs' });

    expect(response.status).toBe(422);
    expect(response.body.error.message).toMatch(/unknown unit/i);
  });

  it('rejects cross-category conversion and names both categories', async () => {
    const { token } = await makeOperator();

    const response = await request(app)
      .post(`${BASE}/convert`)
      .set('authorization', `Bearer ${token}`)
      .send({ value: 1, from: 'bar', to: 'mg/L' });

    expect(response.status).toBe(422);
    expect(response.body.error.message).toMatch(/different quantities/i);
    expect(JSON.stringify(response.body.error.details)).toMatch(/pressure/);
  });

  it('rejects a non-numeric value', async () => {
    const { token } = await makeOperator();

    const response = await request(app)
      .post(`${BASE}/convert`)
      .set('authorization', `Bearer ${token}`)
      .send({ value: 'abc', from: 'bar', to: 'psi' });

    expect(response.status).toBe(422);
  });

  it('forbids a user without the calculation permission', async () => {
    // A user with no plant membership has no calculation:run permission.
    const user = await createTestUser({ email: 'nobody@example.com', passwordHash });
    const token = await signAccessToken({
      subject: user.id,
      email: user.email,
      role: 'user',
    });

    const response = await request(app)
      .post(`${BASE}/convert`)
      .set('authorization', `Bearer ${token}`)
      .send({ value: 1, from: 'bar', to: 'psi' });

    expect(response.status).toBe(403);
  });
});
