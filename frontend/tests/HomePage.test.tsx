import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from '@/app/store';
import { HomePage } from '@/pages/HomePage';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubApi(handler: (url: string) => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      // RTK Query hands fetch a Request object, not a string.
      const url = input instanceof Request ? input.url : String(input);
      return handler(url);
    })
  );
}

function renderPage() {
  const store = createStore();
  return render(
    <Provider store={store}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </Provider>
  );
}

describe('HomePage', () => {
  beforeEach(() => {
    stubApi((url) => {
      if (url.endsWith('/health/db')) {
        return json({
          data: { status: 'ok', engine: 'postgresql', version: 'PostgreSQL 17.11', latencyMs: 4 },
        });
      }
      if (url.endsWith('/health')) {
        return json({
          data: {
            status: 'ok',
            service: 'RO-Wise',
            environment: 'test',
            uptimeSeconds: 90,
            timestamp: new Date().toISOString(),
          },
        });
      }
      return json({ error: { code: 'ROUTE_NOT_FOUND', message: 'nope' } }, 404);
    });
  });

  it('reports the database version once health resolves', async () => {
    renderPage();

    expect(await screen.findByText('PostgreSQL 17.11')).toBeInTheDocument();
  });

  it('renders the API environment and a humanised uptime', async () => {
    renderPage();

    expect(await screen.findByText('test')).toBeInTheDocument();
    expect(await screen.findByText('1m 30s')).toBeInTheDocument();
  });

  it('shows an actionable error state when the API is down', async () => {
    stubApi(() => json({ error: { code: 'INTERNAL_ERROR', message: 'boom' } }, 500));
    renderPage();

    expect(await screen.findByText('API unreachable')).toBeInTheDocument();
    expect(screen.getByText(/npm run dev:api/)).toBeInTheDocument();
  });

  it('marks the foundation phase as complete', async () => {
    renderPage();

    expect(await screen.findByText('Foundation')).toBeInTheDocument();
  });
});
