import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from '@/components/RequireAuth';
import { Topbar } from '@/components/layout/Topbar';
import { UsersPage } from '@/pages/UsersPage';
import { authenticatedState, renderWithProviders, stateWithPermissions, testUser } from './utils/render';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const PLANT_ID = '22222222-2222-4222-8222-222222222222';

const USERS = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'operator@ro-wise.local',
    fullName: 'Operator User',
    globalRole: 'user',
    status: 'active',
    mustChangePassword: false,
    tempPasswordExpiresAt: null,
    lastLoginAt: '2026-11-10T08:00:00.000Z',
    createdAt: '2026-10-01T00:00:00.000Z',
    plants: [{ plantId: PLANT_ID, code: 'RW-KHI-01', name: 'Karachi Industrial RO-1', role: 'operator' }],
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    email: 'new.hire@ro-wise.local',
    fullName: 'New Hire',
    globalRole: 'user',
    status: 'active',
    mustChangePassword: true,
    tempPasswordExpiresAt: '2026-11-15T08:00:00.000Z',
    lastLoginAt: null,
    createdAt: '2026-11-11T00:00:00.000Z',
    plants: [],
  },
];

function stubFetch(calls: { url: string; method: string; body?: unknown }[], delivery: 'sent' | 'failed' = 'sent') {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(String(input), init);
      const text = request.method === 'GET' ? '' : await request.clone().text();
      const body = text ? JSON.parse(text) : undefined;
      calls.push({ url: request.url, method: request.method, body });
      if (request.url.endsWith('/users/me/email')) {
        return json({ data: { challengeId: 'c-1', newEmail: body.newEmail, delivery: 'email' } });
      }
      if (request.url.endsWith('/users/me/email/verify')) return json({ data: { email: 'owner@example.org' } });
      if (request.url.endsWith('/reset-credentials')) {
        return json({ data: { user: { ...USERS[0], email: 'real@example.org' }, delivery: { status: 'sent', message: 'sent' } } });
      }
      if (request.url.includes('/users') && request.method === 'PATCH') return json({ data: { ...USERS[0], ...body } });
      if (request.url.includes('/users') && request.method === 'POST') {
        return json(
          {
            data: {
              user: { ...USERS[1], email: body.email, fullName: body.fullName, plants: [] },
              delivery:
                delivery === 'sent'
                  ? { status: 'sent', message: `Credentials e-mailed to ${body.email}` }
                  : { status: 'failed', message: 'The e-mail could not be sent: auth failed' },
              // secrets-allow: fake fixture returned by the stubbed API
              ...(delivery === 'failed' ? { temporaryPassword: 'Tmp-Pass-Abc234xy' } : {}),
            },
          },
          201
        );
      }
      if (request.url.includes('/users')) {
        return json({ data: USERS, meta: { page: 1, pageSize: 20, total: 2, totalPages: 1 } });
      }
      if (request.url.includes('/plants')) {
        return json({
          data: [{ id: PLANT_ID, code: 'RW-KHI-01', name: 'Karachi Industrial RO-1' }],
          meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
        });
      }
      return json({ data: [] });
    })
  );
}

afterEach(() => vi.unstubAllGlobals());

const adminState = stateWithPermissions(['user:manage', 'plant:read'], { globalRole: 'super_admin' });

describe('UsersPage', () => {
  it('lists staff with plant access and first-sign-in status', async () => {
    stubFetch([]);
    renderWithProviders(<UsersPage />, { preloaded: adminState });

    expect(await screen.findByText('Operator User')).toBeInTheDocument();
    expect(screen.getByText('RW-KHI-01 · Operator')).toBeInTheDocument();
    expect(screen.getByText('Awaiting first sign-in')).toBeInTheDocument();
    expect(screen.getByText('No plant assigned')).toBeInTheDocument();
  });

  it('creates an account with a plant role and confirms the e-mail', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = [];
    stubFetch(calls);
    const user = userEvent.setup();
    renderWithProviders(<UsersPage />, { preloaded: adminState });

    await user.click(await screen.findByRole('button', { name: /new account/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/full name/i), 'Night Operator');
    await user.type(within(dialog).getByLabelText(/work e-mail/i), 'night@ro-wise.local');
    await user.click(within(dialog).getByRole('button', { name: /add plant/i }));
    await user.click(within(dialog).getByRole('button', { name: /create account/i }));

    const post = calls.find((call) => call.method === 'POST');
    expect(post?.body).toMatchObject({
      email: 'night@ro-wise.local',
      fullName: 'Night Operator',
      globalRole: 'user',
      plants: [{ plantId: PLANT_ID, role: 'operator' }],
    });
    expect(await screen.findByText(/credentials sent/i)).toBeInTheDocument();
    expect(screen.queryByText('Tmp-Pass-Abc234xy')).not.toBeInTheDocument();
  });

  it('shows the temporary password once when the e-mail fails', async () => {
    stubFetch([], 'failed');
    const user = userEvent.setup();
    renderWithProviders(<UsersPage />, { preloaded: adminState });

    await user.click(await screen.findByRole('button', { name: /new account/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/full name/i), 'Day Operator');
    await user.type(within(dialog).getByLabelText(/work e-mail/i), 'day@ro-wise.local');
    await user.click(within(dialog).getByRole('button', { name: /create account/i }));

    expect(await screen.findByText('Tmp-Pass-Abc234xy')).toBeInTheDocument();
    expect(screen.getByText(/was not delivered/i)).toBeInTheDocument();
  });
});

describe('managing existing accounts', () => {
  type Calls = { url: string; method: string; body?: unknown }[];

  it('changes a staff e-mail and sends a new password to the new address', async () => {
    const calls: Calls = [];
    stubFetch(calls);
    const user = userEvent.setup();
    // Signed in as someone who is not in the list, so every row is another person.
    renderWithProviders(<UsersPage />, { preloaded: stateWithPermissions(['user:manage'], { id: 'admin-id', globalRole: 'super_admin' }) });

    const row = (await screen.findByText('Operator User')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: /edit/i }));
    const dialog = await screen.findByRole('dialog');
    const email = within(dialog).getByLabelText(/work e-mail/i);
    await user.clear(email);
    await user.type(email, 'real@example.org');
    expect(within(dialog).getByRole('checkbox', { name: /new temporary password/i })).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: /save & send new password/i }));

    expect(await screen.findByText(/credentials sent/i)).toBeInTheDocument();
    expect(calls.find((call) => call.method === 'PATCH')?.body).toMatchObject({ email: 'real@example.org' });
    expect(calls.some((call) => call.url.endsWith('/reset-credentials'))).toBe(true);
    // Plant access was untouched, so nothing is sent for it.
    expect(calls.some((call) => call.url.includes('/members'))).toBe(false);
  });

  it('gives an existing account access to a plant', async () => {
    const calls: Calls = [];
    stubFetch(calls);
    const user = userEvent.setup();
    renderWithProviders(<UsersPage />, { preloaded: adminState });

    const row = (await screen.findByText('New Hire')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: /edit/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /add plant/i }));
    await user.click(within(dialog).getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const added = calls.find((call) => call.url.endsWith(`/plants/${PLANT_ID}/members`));
    expect(added).toMatchObject({ method: 'POST', body: { userId: USERS[1]!.id, role: 'operator' } });
  });

  it('asks before deactivating', async () => {
    const calls: Calls = [];
    stubFetch(calls);
    const user = userEvent.setup();
    renderWithProviders(<UsersPage />, { preloaded: adminState });

    const row = (await screen.findByText('New Hire')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: /deactivate/i }));
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /deactivate account/i }));
    await waitFor(() => expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({ status: 'inactive' }));
  });

  it('changes your own name and shows it in the top bar at once', async () => {
    const calls: Calls = [];
    stubFetch(calls);
    const user = userEvent.setup();
    renderWithProviders(<Topbar />, { preloaded: adminState });

    await user.click(screen.getByRole('button', { name: /operator user/i }));
    await user.click(screen.getByRole('menuitem', { name: /change name/i }));
    const name = within(await screen.findByRole('dialog')).getByLabelText(/full name/i);
    await user.clear(name);
    await user.type(name, 'Sohaib Ahmed');
    await user.click(screen.getByRole('button', { name: /save name/i }));

    expect(await screen.findByRole('button', { name: /sohaib ahmed/i })).toBeInTheDocument();
    expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({ fullName: 'Sohaib Ahmed' });
  });

  it('changes your own e-mail with a code, then signs you out', async () => {
    const calls: Calls = [];
    stubFetch(calls);
    const user = userEvent.setup();
    const { store } = renderWithProviders(<UsersPage />, { preloaded: adminState });

    await user.click(await screen.findByRole('button', { name: /change e-mail/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/new e-mail/i), 'owner@example.org');
    await user.type(within(dialog).getByLabelText(/current password/i), 'RoWise@2026');
    await user.click(within(dialog).getByRole('button', { name: /send code/i }));
    await user.click(await within(dialog).findByLabelText('Confirmation code digit 1'));
    await user.paste('123456');

    await waitFor(() => expect(store.getState().auth.status).toBe('anonymous'));
    expect(store.getState().auth.endedReason).toBe('email');
    expect(calls.find((call) => call.url.endsWith('/verify'))?.body).toEqual({ challengeId: 'c-1', code: '123456' });
  });
});

describe('first sign-in guard', () => {
  it('sends a user with a temporary password to the change-password screen', () => {
    renderWithProviders(<div />, {
      route: '/',
      preloaded: authenticatedState(testUser({ mustChangePassword: true })),
      routes: (
        <Routes>
          <Route path="/change-password" element={<p>change-password-screen</p>} />
          <Route
            path="/"
            element={
              <RequireAuth>
                <p>dashboard</p>
              </RequireAuth>
            }
          />
        </Routes>
      ),
    });
    expect(screen.getByText('change-password-screen')).toBeInTheDocument();
  });
});
