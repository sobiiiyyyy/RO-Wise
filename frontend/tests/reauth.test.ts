import { describe, expect, it, vi } from 'vitest';
import { createStore } from '@/app/store';
import { healthApi } from '@/features/health/api';

/**
 * Single-flight refresh.
 *
 * The scenario: the access token has expired, and two requests fire at once. Both
 * receive 401. If each refreshed independently they would race — and because the
 * server rotates refresh tokens and revokes the family on replay, the loser of the
 * race would log the user out. Exactly one refresh must happen.
 */

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const HEALTH = { data: { status: 'ok', service: 'RO-Wise', environment: 'test', uptimeSeconds: 5, timestamp: '' } };
const DB_HEALTH = { data: { status: 'ok', engine: 'postgresql', version: 'PostgreSQL 17.11', latencyMs: 3 } };
const REFRESHED = {
  data: {
    accessToken: 'second-token',
    expiresIn: 900,
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'a@example.com',
      fullName: 'Test User',
      globalRole: 'user',
      status: 'active',
      permissions: [],
      plants: [],
      lastLoginAt: null,
    },
  },
};

const expiredState = {
  auth: {
    accessToken: 'first-token',
    user: null,
    status: 'authenticated' as const,
  },
};

describe('baseQueryWithReauth', () => {
  it('refreshes exactly once for concurrent 401s and replays both requests', async () => {
    let refreshCalls = 0;
    let healthCalls = 0;
    const seenAuthHeaders: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input);
        const authorization =
          input instanceof Request
            ? input.headers.get('authorization')
            : new Headers(init?.headers).get('authorization');
        if (authorization) seenAuthHeaders.push(authorization);

        if (url.includes('/auth/refresh')) {
          refreshCalls += 1;
          return json(REFRESHED);
        }

        healthCalls += 1;

        // The stale token is rejected; the refreshed one is accepted.
        if (authorization === 'Bearer second-token') {
          return json(url.includes('/health/db') ? DB_HEALTH : HEALTH);
        }

        return json({ error: { code: 'TOKEN_EXPIRED', message: 'expired' } }, 401);
      })
    );

    const store = createStore(expiredState);

    const [health, dbHealth] = await Promise.all([
      store.dispatch(healthApi.endpoints.getHealth.initiate()),
      store.dispatch(healthApi.endpoints.getDatabaseHealth.initiate()),
    ]);

    expect(refreshCalls).toBe(1);
    expect(healthCalls).toBe(4); // two rejected, two replayed
    expect(health.isSuccess).toBe(true);
    expect(dbHealth.isSuccess).toBe(true);
    expect(store.getState().auth.accessToken).toBe('second-token');
    expect(seenAuthHeaders).toContain('Bearer first-token');
    expect(seenAuthHeaders).toContain('Bearer second-token');

    vi.unstubAllGlobals();
  });

  it('logs the user out when the refresh itself fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.includes('/auth/refresh')) {
          return json({ error: { code: 'TOKEN_INVALID', message: 'nope' } }, 401);
        }
        return json({ error: { code: 'TOKEN_EXPIRED', message: 'expired' } }, 401);
      })
    );

    const store = createStore(expiredState);
    const result = await store.dispatch(healthApi.endpoints.getHealth.initiate());

    expect(result.isUninitialized).toBe(true);
    expect(healthApi.endpoints.getHealth.select()(store.getState()).data).toBeUndefined();
    expect(store.getState().auth.status).toBe('anonymous');
    expect(store.getState().auth.accessToken).toBeNull();

    vi.unstubAllGlobals();
  });

  it('does not attempt a refresh for a failed login', async () => {
    let refreshCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.includes('/auth/refresh')) {
          refreshCalls += 1;
          return json(REFRESHED);
        }
        return json({ error: { code: 'INVALID_CREDENTIALS', message: 'bad' } }, 401);
      })
    );

    const { authApi } = await import('@/features/auth/api');
    const store = createStore({ auth: { accessToken: null, user: null, status: 'anonymous' } });

    await store.dispatch(
      authApi.endpoints.login.initiate({ email: 'a@example.com', password: 'WrongPassword1' })
    );

    // Refreshing on a rejected login would loop forever.
    expect(refreshCalls).toBe(0);

    vi.unstubAllGlobals();
  });
});
