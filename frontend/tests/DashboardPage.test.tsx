import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DashboardPage } from '@/pages/DashboardPage';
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
  myRole: 'plant_manager',
  memberCount: 2,
};

const SUMMARY = {
  plant: { id: PLANT.id, code: 'RW-KHI-01', name: 'Karachi Industrial RO-1', designRecoveryPct: 65 },
  windowDays: 30,
  generatedAt: '2026-11-01T00:00:00.000Z',
  kpis: {
    plantsInScope: 2,
    readingsInWindow: 32,
    drafts: 1,
    voided: 1,
    outOfRange: 3,
    parametersRecorded: 14,
  },
  latestByPoint: [
    {
      samplePoint: 'permeate',
      sampledAt: '2026-10-31T08:00:00.000Z',
      status: 'final',
      measurements: [
        { code: 'TDS', name: 'Total Dissolved Solids', value: 30, unit: 'mg/L', withinRange: true },
      ],
    },
  ],
  trends: [
    {
      parameter: { code: 'TDS', name: 'Total Dissolved Solids', unit: 'mg/L' },
      samplePoint: 'raw_feed',
      points: [
        { sampledAt: '2026-10-29T08:00:00.000Z', value: 1200 },
        { sampledAt: '2026-10-31T08:00:00.000Z', value: 1240 },
      ],
    },
    {
      parameter: { code: 'TDS', name: 'Total Dissolved Solids', unit: 'mg/L' },
      samplePoint: 'permeate',
      points: [
        { sampledAt: '2026-10-29T08:00:00.000Z', value: 28 },
        { sampledAt: '2026-10-31T08:00:00.000Z', value: 30 },
      ],
    },
  ],
  recentReadings: [
    {
      id: 'r1',
      plantId: PLANT.id,
      plantCode: 'RW-KHI-01',
      plantName: 'Karachi Industrial RO-1',
      samplePoint: 'permeate',
      sampledAt: '2026-10-31T08:00:00.000Z',
      status: 'final',
      notes: null,
      voidReason: null,
      recordedBy: { id: 'u1', fullName: 'Operator User' },
      itemCount: 17,
    },
  ],
};

function stubFetch(summary: unknown = SUMMARY) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/dashboard/summary')) return json({ data: summary });
      if (url.includes('/plants')) {
        return json({ data: [PLANT], meta: { page: 1, pageSize: 50, total: 1, totalPages: 1 } });
      }
      return json({ data: [] });
    })
  );
}

const managerState = stateWithPermissions(['plant:read', 'reading:read'], {
  plants: [{ plantId: PLANT.id, code: 'RW-KHI-01', name: 'Karachi Industrial RO-1', role: 'plant_manager' }],
});

describe('DashboardPage', () => {
  it('shows the KPIs for the plant in scope', async () => {
    stubFetch();
    renderWithProviders(<DashboardPage />, { preloaded: managerState });

    expect(await screen.findByText('32')).toBeInTheDocument(); // readings in window
    expect(screen.getByText('14')).toBeInTheDocument(); // parameters recorded
    expect(screen.getByText('3')).toBeInTheDocument(); // out of range
    expect(screen.getByText('2')).toBeInTheDocument(); // plants in scope
    expect(screen.getByText(/1 draft · 1 voided/)).toBeInTheDocument();
  });

  it('flags out-of-range measurements for review', async () => {
    stubFetch();
    renderWithProviders(<DashboardPage />, { preloaded: managerState });

    expect(await screen.findByText('Review needed')).toBeInTheDocument();
  });

  it('shows the latest reading per sample point and the recent readings', async () => {
    stubFetch();
    renderWithProviders(<DashboardPage />, { preloaded: managerState });

    // "Permeate" legitimately appears twice: latest-by-point and recent readings.
    expect(await screen.findByLabelText(/TDS 30/)).toBeInTheDocument();
    expect(screen.getAllByText('Permeate').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('final').length).toBeGreaterThan(0);
  });

  it('renders an empty state when the user has no plant', async () => {
    stubFetch({
      ...SUMMARY,
      plant: null,
      kpis: {
        plantsInScope: 0,
        readingsInWindow: 0,
        drafts: 0,
        voided: 0,
        outOfRange: 0,
        parametersRecorded: 0,
      },
      latestByPoint: [],
      trends: [],
      recentReadings: [],
    });
    renderWithProviders(<DashboardPage />, { preloaded: managerState });

    expect(await screen.findByText(/no plant in scope/i)).toBeInTheDocument();
  });

  it('says when the window is empty and offers a longer one', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes('/dashboard/summary')) return json({ data: [PLANT], meta: { page: 1, pageSize: 50, total: 1, totalPages: 1 } });
      urls.push(url);
      const days = url.includes('days=90') ? 90 : 30;
      return json({ data: { ...SUMMARY, windowDays: days, kpis: { ...SUMMARY.kpis, readingsInWindow: days === 90 ? 32 : 0 } } });
    }));
    renderWithProviders(<DashboardPage />, { preloaded: stateWithPermissions(['plant:read', 'reading:read']) });

    expect(await screen.findByText(/no readings in the last 30 days/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /show the last 90 days/i }));
    await waitFor(() => expect(screen.queryByText(/no readings in the last/i)).not.toBeInTheDocument());
    expect(urls.at(-1)).toContain('days=90');
  });

  it('reports a clean bill of health when nothing is out of range', async () => {
    stubFetch({ ...SUMMARY, kpis: { ...SUMMARY.kpis, outOfRange: 0 } });
    renderWithProviders(<DashboardPage />, { preloaded: managerState });

    expect(await screen.findByText('All plausible')).toBeInTheDocument();
  });
});
