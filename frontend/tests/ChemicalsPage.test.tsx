import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChemicalsPage } from '@/pages/ChemicalsPage';
import { renderWithProviders, stateWithPermissions } from './utils/render';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const PLANT_ID = '22222222-2222-4222-8222-222222222222';
const CHEMICAL_ID = '33333333-3333-4333-8333-333333333333';

const CHEMICAL = {
  id: CHEMICAL_ID,
  code: 'AS-PBTC',
  name: 'Phosphonate antiscalant',
  category: 'antiscalant',
  manufacturer: 'Generic',
  productStrengthPct: 50,
  densityKgL: 1.27,
  doseMinMgL: 2,
  doseMaxMgL: 5,
  hazardClass: 'Corrosive (8)',
  notes: null,
  isActive: true,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
};

const STOCK = [
  {
    plantId: PLANT_ID,
    chemical: { id: CHEMICAL_ID, code: 'AS-PBTC', name: 'Phosphonate antiscalant', category: 'antiscalant', productStrengthPct: 50, densityKgL: 1.27 },
    unit: 'kg',
    reorderLevel: 100,
    balance: 64.5,
    belowReorder: true,
    lastReceiptAt: '2026-10-13T08:00:00.000Z',
    lastConsumptionAt: '2026-11-10T18:00:00.000Z',
    avgDailyConsumption: 9.5,
    daysOfCover: 6.8,
  },
];

function stubFetch(calls: { url: string; method: string; body?: unknown }[] = []) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(String(input), init);
      const url = request.url;
      const body = request.method === 'POST' ? await request.clone().json() : undefined;
      calls.push({ url, method: request.method, body });

      if (url.includes('/inventory/transactions') && request.method === 'POST') {
        return json({ data: { id: 'tx1', ...body } }, 201);
      }
      if (url.includes('/inventory/transactions')) {
        return json({ data: [], meta: { page: 1, pageSize: 10, total: 0, totalPages: 0 } });
      }
      if (url.includes('/inventory/consumption')) {
        return json({
          data: {
            days: 30,
            series: [{ chemicalId: CHEMICAL_ID, code: 'AS-PBTC', name: 'Phosphonate antiscalant', unit: 'kg' }],
            points: [
              { date: '2026-11-10', values: { [CHEMICAL_ID]: 9.1 } },
              { date: '2026-11-11', values: { [CHEMICAL_ID]: 9.8 } },
            ],
          },
        });
      }
      if (url.includes('/inventory')) return json({ data: STOCK });
      if (url.includes('/chemicals')) {
        return json({ data: [CHEMICAL], meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 } });
      }
      if (url.includes('/plants')) {
        return json({
          data: [{ id: PLANT_ID, code: 'RW-KHI-01', name: 'Karachi Industrial RO-1' }],
          meta: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
        });
      }
      return json({ data: [] });
    })
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('ChemicalsPage', () => {
  it('shows plant stock with a reorder warning', async () => {
    stubFetch();
    renderWithProviders(<ChemicalsPage />, {
      preloaded: stateWithPermissions(['plant:read', 'chemical:read', 'inventory:read']),
    });

    const row = (await screen.findAllByText('Phosphonate antiscalant'))
      .map((element) => element.closest('tr'))
      .find(Boolean) as HTMLElement;
    expect(within(row).getByText('64.5')).toBeInTheDocument();
    expect(within(row).getByText(/reorder now/i)).toBeInTheDocument();
    expect(screen.getByText('Reorder needed')).toBeInTheDocument();
    expect(await screen.findByText(/daily consumption/i)).toBeInTheDocument();
    // Read-only role: no movement buttons.
    expect(screen.queryByRole('button', { name: /record movement/i })).not.toBeInTheDocument();
  });

  it('records a consumption against the ledger', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = [];
    stubFetch(calls);
    const user = userEvent.setup();
    renderWithProviders(<ChemicalsPage />, {
      preloaded: stateWithPermissions(['plant:read', 'chemical:read', 'inventory:read', 'inventory:transact']),
    });

    await user.click(await screen.findByRole('button', { name: /^use$/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/quantity/i), '9.5');
    await user.click(within(dialog).getByRole('button', { name: /^record$/i }));

    const post = calls.find((call) => call.method === 'POST' && call.url.includes('/inventory/transactions'));
    expect(post?.url).toContain(`/plants/${PLANT_ID}/inventory/transactions`);
    expect(post?.body).toMatchObject({ chemicalId: CHEMICAL_ID, type: 'consumption', quantity: 9.5 });
  });

  it('keeps the form and its id when a save gets no reply, so the retry is the same movement', async () => {
    const calls: { url: string; method: string; body?: unknown }[] = [];
    stubFetch(calls);
    const working = globalThis.fetch;
    let dropped = false;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const { url, method } = input as Request;
      const response = await working(input, init);
      if (method === 'POST' && !dropped) {
        dropped = true;
        throw new TypeError('Failed to fetch');
      }
      // The first save did reach the server, so the reloaded stock is different.
      if (dropped && url.endsWith('/inventory')) return json({ data: [{ ...STOCK[0], balance: 55 }] });
      return response;
    }));
    const user = userEvent.setup();
    renderWithProviders(<ChemicalsPage />, {
      preloaded: stateWithPermissions(['plant:read', 'chemical:read', 'inventory:read', 'inventory:transact']),
    });

    await user.click(await screen.findByRole('button', { name: /^use$/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/quantity/i), '9.5');
    await user.click(within(dialog).getByRole('button', { name: /^record$/i }));
    expect((await screen.findAllByText('55')).length).toBeGreaterThan(0);
    expect(within(dialog).getByLabelText(/quantity/i)).toHaveValue(9.5);
    await user.click(within(dialog).getByRole('button', { name: /^record$/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const [first, second] = calls.filter((call) => call.method === 'POST').map((call) => call.body as { id: string });
    expect(first?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toEqual(first);
  });

  it('lists master data and offers creation only to managers of master data', async () => {
    stubFetch();
    const user = userEvent.setup();
    renderWithProviders(<ChemicalsPage />, {
      preloaded: stateWithPermissions(['plant:read', 'chemical:read', 'chemical:manage', 'inventory:read']),
    });

    await user.click(await screen.findByRole('tab', { name: /master data/i }));
    expect(await screen.findByText('1.27 kg/L')).toBeInTheDocument();
    expect(screen.getByText('2–5 mg/L')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /new chemical/i })).toBeInTheDocument();
  });
});
