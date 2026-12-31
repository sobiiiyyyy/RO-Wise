import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PlantsPage } from '@/pages/PlantsPage';
import { renderWithProviders, stateWithPermissions } from './utils/render';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const PLANT = {
  id: '22222222-2222-4222-8222-222222222222',
  code: 'RW-KHI-01',
  name: 'Karachi Industrial RO-1',
  location: 'Korangi, Karachi',
  feedSource: 'groundwater',
  designCapacityM3h: 50,
  designRecoveryPct: 65,
  designPressureBar: 15.5,
  designTemperatureC: 30,
  stages: 2,
  vesselsTotal: 6,
  membranesPerVessel: 6,
  membraneModel: 'FILMTEC BW30-400',
  status: 'active',
  notes: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  myRole: 'plant_manager',
  memberCount: 3,
};

const LIST = {
  data: [PLANT],
  meta: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
};

function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      // RTK Query builds a Request object, so the method lives on it rather than on init.
      const method = input instanceof Request ? input.method : init?.method;
      return handler(url, { ...(init ?? {}), method });
    })
  );
}

/** A manager: may read and edit plants and manage members, but not create plants. */
const managerState = stateWithPermissions(['plant:read', 'plant:update', 'plant:members:manage']);

/** An administrator who may create plants. */
const adminState = stateWithPermissions(['plant:create', 'plant:read', 'plant:update'], {
  globalRole: 'super_admin',
});

describe('PlantsPage', () => {
  it('renders the plants the caller can see', async () => {
    stubFetch(() => json(LIST));
    renderWithProviders(<PlantsPage />, { preloaded: managerState });

    expect(await screen.findByText('Karachi Industrial RO-1')).toBeInTheDocument();
    expect(screen.getByText(/RW-KHI-01/)).toBeInTheDocument();
    expect(screen.getByText('50 m³/h')).toBeInTheDocument();
    expect(screen.getByText('65%')).toBeInTheDocument();
    expect(screen.getByText('Plant Manager')).toBeInTheDocument();
  });

  it('sends one search after typing stops, and clears it from the empty state', async () => {
    const user = userEvent.setup();
    const searches: string[] = [];
    stubFetch((url) => {
      const search = new URL(url).searchParams.get('search') ?? '';
      searches.push(search);
      return json(search ? { data: [], meta: { ...LIST.meta, total: 0, totalPages: 0 } } : LIST);
    });
    renderWithProviders(<PlantsPage />, { preloaded: managerState });
    await screen.findByText('Karachi Industrial RO-1');

    await user.type(screen.getByLabelText('Search plants'), 'nowhere');
    await user.click(await screen.findByRole('button', { name: 'Clear search' }));
    expect(await screen.findByText('Karachi Industrial RO-1')).toBeInTheDocument();
    expect(searches.filter(Boolean)).toEqual(['nowhere']);
  });

  it('does not offer "New plant" to a manager without plant:create', async () => {
    stubFetch(() => json(LIST));
    renderWithProviders(<PlantsPage />, { preloaded: managerState });

    await screen.findByText('Karachi Industrial RO-1');
    expect(screen.queryByRole('button', { name: /new plant/i })).not.toBeInTheDocument();
  });

  it('offers "New plant" to an administrator and creates one', async () => {
    const user = userEvent.setup();
    let posted = false;

    stubFetch((_url, init) => {
      if (init?.method === 'POST') {
        posted = true;
        return json({ data: { ...PLANT, id: 'new-id', code: 'RW-NEW-01', name: 'New Plant' } }, 201);
      }
      return json(LIST);
    });

    renderWithProviders(<PlantsPage />, { preloaded: adminState });

    await user.click(await screen.findByRole('button', { name: /new plant/i }));

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/plant code/i), 'RW-NEW-01');
    await user.type(within(dialog).getByLabelText(/^name/i), 'New Plant');
    await user.click(within(dialog).getByRole('button', { name: /create plant/i }));

    await waitFor(() => expect(posted).toBe(true));
  });

  it('validates the form before sending anything', async () => {
    const user = userEvent.setup();
    let posted = false;

    stubFetch((_url, init) => {
      if (init?.method === 'POST') posted = true;
      return json(LIST);
    });

    renderWithProviders(<PlantsPage />, { preloaded: adminState });

    await user.click(await screen.findByRole('button', { name: /new plant/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /create plant/i }));

    expect(await within(dialog).findByText(/check the highlighted fields/i)).toBeInTheDocument();
    expect(posted).toBe(false);
  });

  it('shows an empty state when the caller has no plants', async () => {
    stubFetch(() => json({ data: [], meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 } }));
    renderWithProviders(<PlantsPage />, { preloaded: managerState });

    expect(await screen.findByText(/no plants yet/i)).toBeInTheDocument();
  });

  it('opens the members dialog for a plant', async () => {
    const user = userEvent.setup();

    stubFetch((url) => {
      if (url.includes('/members')) {
        return json({
          data: [
            {
              userId: 'u1',
              email: 'manager@ro-wise.local',
              fullName: 'Manager User',
              role: 'plant_manager',
              addedAt: '2026-10-01T00:00:00.000Z',
            },
          ],
        });
      }
      return json(LIST);
    });

    renderWithProviders(<PlantsPage />, { preloaded: managerState });

    await screen.findByText('Karachi Industrial RO-1');
    await user.click(screen.getByRole('button', { name: '3' }));

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Manager User')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/role for manager user/i)).toHaveValue('plant_manager');
  });
});
