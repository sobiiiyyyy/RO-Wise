import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ReadingsPage } from '@/pages/ReadingsPage';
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
  location: null,
  feedSource: 'groundwater',
  designCapacityM3h: 50,
  designRecoveryPct: 65,
  designPressureBar: null,
  designTemperatureC: null,
  stages: null,
  vesselsTotal: null,
  membranesPerVessel: null,
  membraneModel: null,
  status: 'active',
  notes: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  myRole: 'operator',
  memberCount: 2,
};

const READING = {
  id: '33333333-3333-4333-8333-333333333333',
  plantId: PLANT.id,
  plantCode: 'RW-KHI-01',
  plantName: 'Karachi Industrial RO-1',
  samplePoint: 'permeate',
  sampledAt: '2026-10-31T08:00:00.000Z',
  status: 'final',
  notes: null,
  voidReason: null,
  recordedBy: { id: 'u1', fullName: 'Operator User' },
  itemCount: 3,
};

const PARAMETERS = [
  {
    id: 'p-ph',
    code: 'PH',
    name: 'pH',
    category: 'physical',
    canonicalUnit: 'SU',
    minAllowed: 0,
    maxAllowed: 14,
    decimals: 2,
    displayOrder: 10,
  },
  {
    id: 'p-tds',
    code: 'TDS',
    name: 'Total Dissolved Solids',
    category: 'chemical',
    canonicalUnit: 'mg/L',
    minAllowed: 0,
    maxAllowed: 70000,
    decimals: 0,
    displayOrder: 50,
  },
];

function stubFetch(handler: (url: string, init?: RequestInit) => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (input instanceof Request) {
        // RTK Query hands fetch a Request: method AND body live on it, not on init.
        const body = await input.clone().text();
        return handler(input.url, { method: input.method, body });
      }
      return handler(String(input), init);
    })
  );
}

/** Default routing for the readings screen. */
function routeRequest(url: string, init?: RequestInit): Response {
  if (url.includes('/water-quality/parameters')) return json({ data: PARAMETERS });
  if (url.includes('/water-quality/readings')) {
    if (init?.method === 'POST') {
      return json(
        { data: { ...READING, id: 'new-reading', status: 'final', items: [] } },
        201
      );
    }
    return json({ data: [READING], meta: { page: 1, pageSize: 50, total: 1, totalPages: 1 } });
  }
  if (url.includes('/plants')) {
    return json({ data: [PLANT], meta: { page: 1, pageSize: 50, total: 1, totalPages: 1 } });
  }
  return json({ data: [] });
}

const operatorState = stateWithPermissions([
  'plant:read',
  'reading:read',
  'reading:create',
  'reading:update',
]);

describe('ReadingsPage', () => {
  it('lists readings with their status and sample point', async () => {
    stubFetch(routeRequest);
    renderWithProviders(<ReadingsPage />, { preloaded: operatorState });

    // The plant name also appears in the filter <option>, so assert on the row's
    // own unique values instead.
    expect(await screen.findByText('Permeate')).toBeInTheDocument();
    expect(screen.getAllByText('Final').length).toBeGreaterThan(0);
    expect(screen.getByText('Operator User')).toBeInTheDocument();
    expect(screen.getByText('RW-KHI-01')).toBeInTheDocument();
  });

  it('shows an empty state when nothing has been recorded', async () => {
    stubFetch((url, init) =>
      url.includes('/water-quality/readings')
        ? json({ data: [], meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 } })
        : routeRequest(url, init)
    );
    renderWithProviders(<ReadingsPage />, { preloaded: operatorState });

    expect(await screen.findByText(/no readings recorded yet/i)).toBeInTheDocument();
  });

  it('records a reading with a dynamic parameter row', async () => {
    const user = userEvent.setup();
    let postedBody: unknown = null;

    stubFetch((url, init) => {
      if (init?.method === 'POST' && url.includes('/water-quality/readings')) {
        postedBody = JSON.parse(String(init.body));
        return json({ data: { ...READING, id: 'new-reading', items: [] } }, 201);
      }
      return routeRequest(url, init);
    });

    renderWithProviders(<ReadingsPage />, { preloaded: operatorState });

    const openButton = await screen.findByRole('button', { name: /record reading/i });
    // Stays disabled until the plant list arrives — wait for it rather than racing.
    await waitFor(() => expect(openButton).toBeEnabled());
    await user.click(openButton);
    const dialog = await screen.findByRole('dialog');

    // Add a parameter row and fill it.
    await user.selectOptions(within(dialog).getByLabelText(/add a parameter/i), 'p-ph');
    await user.type(within(dialog).getByLabelText(/ph value/i), '7.4');

    await user.click(within(dialog).getByRole('button', { name: /save final reading/i }));

    await waitFor(() => expect(postedBody).not.toBeNull());

    const body = postedBody as {
      samplePoint: string;
      status: string;
      items: { parameterId: string; value: number; unit: string }[];
    };

    expect(body.status).toBe('final');
    expect(body.samplePoint).toBe('raw_feed');
    expect(body.items).toEqual([{ parameterId: 'p-ph', value: 7.4, unit: 'SU' }]);
  });

  it('refuses to submit with no measurements and says why', async () => {
    const user = userEvent.setup();
    stubFetch(routeRequest);

    renderWithProviders(<ReadingsPage />, { preloaded: operatorState });

    await user.click(await screen.findByRole('button', { name: /record reading/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /save final reading/i }));

    expect(await within(dialog).findByText(/record at least one parameter/i)).toBeInTheDocument();
  });

  it('opens a reading and flags out-of-range values', async () => {
    const user = userEvent.setup();

    stubFetch((url, init) => {
      if (/\/readings\/[0-9a-f-]{36}$/.test(url)) {
        return json({
          data: {
            ...READING,
            items: [
              {
                parameterId: 'p-ph',
                code: 'PH',
                name: 'pH',
                unit: 'SU',
                value: 14.8,
                minAllowed: 0,
                maxAllowed: 14,
                withinRange: false,
              },
            ],
          },
        });
      }
      return routeRequest(url, init);
    });

    renderWithProviders(<ReadingsPage />, { preloaded: operatorState });

    await user.click(await screen.findByRole('button', { name: /view/i }));
    const dialog = await screen.findByRole('dialog');

    expect(await within(dialog).findByText('Out of range')).toBeInTheDocument();
  });
});
