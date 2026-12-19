import express, { type NextFunction, type Request, type Response } from 'express';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppError } from '../src/utils/errors.ts';
import { hashPassword } from '../src/utils/password.ts';
import { authenticate } from '../src/middlewares/authenticate.ts';
import { requirePermission } from '../src/middlewares/authorize.ts';
import { addMembership, createTestPlant, createTestUser, resetOperationalData } from './helpers/db.ts';

/**
 * Authorisation matrix tests.
 *
 * These run against a deliberately tiny Express app rather than the real router:
 * the subject under test is the middleware contract (401 vs 403, and which
 * permission gates which route), not any particular endpoint. Phase 4 adds the
 * plant-scope half of the story with its IDOR test.
 */

const app = express();

app.get('/admin-only', authenticate, requirePermission('user:manage'), (_req, res) => {
  res.json({ data: { ok: true } });
});

app.get(
  '/audit-only',
  authenticate,
  requirePermission('audit:read'),
  (_req, res) => {
    res.json({ data: { ok: true } });
  }
);

// Minimal error mapping mirroring the real handler.
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof AppError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'boom' } });
});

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
  const { signAccessToken } = await import('../src/utils/tokens.ts');
  return signAccessToken({ subject: userId, email, role });
}

type PlantRoleName = 'plant_manager' | 'engineer' | 'operator' | 'viewer';

async function getUserWithRole(
  email: string,
  globalRole: 'user' | 'super_admin',
  plantRole?: PlantRoleName
) {
  const user = await createTestUser({ email, passwordHash, role: globalRole });
  if (plantRole) {
    const plantId = await createTestPlant(`TST-${user.id.slice(0, 6)}`, 'Test Plant');
    await addMembership(plantId, user.id, plantRole);
  }
  return user;
}

describe('authenticate', () => {
  it('rejects a request with no Authorization header', async () => {
    const response = await request(app).get('/admin-only');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects a non-Bearer scheme', async () => {
    const user = await getUserWithRole('basic@example.com', 'user');
    const token = await tokenFor(user.id, user.email);

    const response = await request(app).get('/admin-only').set('authorization', `Basic ${token}`);
    expect(response.status).toBe(401);
  });

  it('accepts a valid token', async () => {
    const user = await getUserWithRole('valid@example.com', 'super_admin');
    const token = await tokenFor(user.id, user.email, 'super_admin');

    const response = await request(app).get('/admin-only').set('authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
  });
});

describe('requirePermission', () => {
  it('allows a super admin', async () => {
    const user = await getUserWithRole('admin@example.com', 'super_admin');
    const token = await tokenFor(user.id, user.email, 'super_admin');

    const response = await request(app).get('/admin-only').set('authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
  });

  it('denies a plain user with 403, not 401 — they are authenticated, just not allowed', async () => {
    const user = await getUserWithRole('plain@example.com', 'user');
    const token = await tokenFor(user.id, user.email, 'user');

    const response = await request(app).get('/admin-only').set('authorization', `Bearer ${token}`);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
    expect(response.body.error.message).toContain('user:manage');
  });

  it('grants plant-derived permissions the global role does not have', async () => {
    const user = await getUserWithRole('manager@example.com', 'user', 'plant_manager');
    const token = await tokenFor(user.id, user.email, 'user');

    // audit:read comes from the plant_manager membership, not from global_role.
    const response = await request(app).get('/audit-only').set('authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
  });

  it('does not grant a permission to an operator that belongs to a manager', async () => {
    const user = await getUserWithRole('operator@example.com', 'user', 'operator');
    const token = await tokenFor(user.id, user.email, 'user');

    const response = await request(app).get('/audit-only').set('authorization', `Bearer ${token}`);
    expect(response.status).toBe(403);
  });
});
