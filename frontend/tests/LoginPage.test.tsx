import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LoginPage } from '@/pages/LoginPage';
import { renderWithProviders } from './utils/render';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      return handler(url, init);
    })
  );
}

const SESSION = {
  data: {
    accessToken: 'fresh-token',
    expiresIn: 900,
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'operator@ro-wise.local',
      fullName: 'Operator User',
      globalRole: 'user',
      status: 'active',
      permissions: ['plant:read'],
      plants: [],
      lastLoginAt: null,
    },
  },
};

function loginResponse(url: string) {
  if (url.endsWith('/login/verify')) return json(SESSION);
  return json({ data: { challengeId: 'test-challenge', delivery: 'email' } });
}

function renderLogin() {
  return renderWithProviders(<div />, {
    route: '/login',
    routes: (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<p>dashboard-marker</p>} />
      </Routes>
    ),
  });
}

describe('LoginPage', () => {
  it('renders the sign-in form', () => {
    stubFetch(() => json({}));
    renderLogin();

    expect(screen.getByRole('heading', { name: /sign in to your account/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/e-mail/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
  });

  it('validates on the client before reaching the network', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    renderLogin();

    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText(/enter a valid e-mail address/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();
    // The shared Zod schema rejected it, so no request was made.
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('signs in and redirects to the dashboard', async () => {
    const user = userEvent.setup();
    stubFetch(loginResponse);
    const { store } = renderLogin();

    await user.type(screen.getByLabelText(/e-mail/i), 'operator@ro-wise.local');
    await user.type(screen.getByLabelText(/password/i), 'RoWise@2026');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    await screen.findByText(/code we sent to operator@ro-wise\.local/i);
    // Each digit moves to the next box, and the last one submits.
    await user.type(screen.getByLabelText('Verification code digit 1'), '1');
    await user.keyboard('23456');

    expect(await screen.findByText('dashboard-marker')).toBeInTheDocument();
    expect(store.getState().auth.accessToken).toBe('fresh-token');
    expect(store.getState().auth.status).toBe('authenticated');
  });

  it('shows the API error message when credentials are rejected', async () => {
    const user = userEvent.setup();
    stubFetch(() =>
      json(
        {
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'E-mail or password is incorrect',
            requestId: 'req-1',
          },
        },
        401
      )
    );
    renderLogin();

    await user.type(screen.getByLabelText(/e-mail/i), 'operator@ro-wise.local');
    await user.type(screen.getByLabelText(/password/i), 'WrongPassword123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/sign-in failed/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/e-mail or password is incorrect/i)).toBeInTheDocument();
  });

  it('clears a wrong code and lets the user try again', async () => {
    const user = userEvent.setup();
    let attempts = 0;
    stubFetch((url) => {
      if (!url.endsWith('/login/verify')) return loginResponse(url);
      attempts += 1;
      return attempts === 1
        ? json({ error: { code: 'INVALID_CODE', message: 'Incorrect or expired code', requestId: 'r' } }, 401)
        : json(SESSION);
    });
    renderLogin();
    await user.type(screen.getByLabelText(/e-mail/i), 'operator@ro-wise.local');
    await user.type(screen.getByLabelText(/password/i), 'RoWise@2026');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    const first = await screen.findByLabelText('Verification code digit 1');
    await user.click(first);
    await user.paste('000000');
    expect(await screen.findByText(/incorrect or expired code|code is incorrect/i)).toBeInTheDocument();
    expect(first).toHaveValue('');
    expect(screen.getByRole('button', { name: /send a new code in/i })).toBeDisabled();

    await user.click(first);
    await user.paste('123456');
    expect(await screen.findByText('dashboard-marker')).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it('never persists the access token to storage', async () => {
    const user = userEvent.setup();
    stubFetch(loginResponse);
    renderLogin();

    await user.type(screen.getByLabelText(/e-mail/i), 'operator@ro-wise.local');
    await user.type(screen.getByLabelText(/password/i), 'RoWise@2026');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    await screen.findByText(/code we sent to operator@ro-wise\.local/i);
    // Each digit moves to the next box, and the last one submits.
    await user.type(screen.getByLabelText('Verification code digit 1'), '1');
    await user.keyboard('23456');

    await screen.findByText('dashboard-marker');

    // The token lives in memory only: an XSS payload cannot read it back later.
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(JSON.stringify(window.localStorage)).not.toContain('fresh-token');
  });
});
