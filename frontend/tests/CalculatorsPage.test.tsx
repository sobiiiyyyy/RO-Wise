import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { calculateDosing, calculateRoPerformance } from '@ro-wise/shared';
import { CalculatorsPage } from '@/pages/CalculatorsPage';
import { renderWithProviders, stateWithPermissions } from './utils/render';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** A fake API that answers with the real shared formulas, so the UI is tested end to end. */
function stubFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(String(input), init);
      const url = request.url;
      if (url.includes('/calculations/ro-performance')) {
        const body = await request.clone().json();
        if (body.permeateFlowM3h >= body.feedFlowM3h) {
          return json(
            {
              error: {
                code: 'VALIDATION_FAILED',
                message: 'Request validation failed',
                details: [{ path: 'permeateFlowM3h', message: 'Permeate flow must be less than feed flow' }],
              },
            },
            422
          );
        }
        const result = calculateRoPerformance(body);
        return json({ data: result.ok ? result.value : null });
      }
      if (url.includes('/calculations/dosing')) {
        const body = await request.clone().json();
        const input = { ...body, productStrengthPct: body.productStrengthPct ?? 50, densityKgL: body.densityKgL ?? 1.27 };
        const result = calculateDosing(input);
        return json({ data: { input, result: result.ok ? result.value : null, chemical: null, warnings: [] } });
      }
      return json({ data: [], meta: { page: 1, pageSize: 50, total: 0, totalPages: 0 } });
    })
  );
}

afterEach(() => vi.unstubAllGlobals());

const state = stateWithPermissions(['plant:read', 'calculation:run', 'chemical:read']);

describe('CalculatorsPage', () => {
  it('shows a worked RO performance example on open', async () => {
    stubFetch();
    renderWithProviders(<CalculatorsPage />, { preloaded: state });

    // 42 / 60 = 70 % recovery; 1 − 28/1250 = 97.76 % rejection; 14.5 − 12.8 = 1.7 bar
    const recovery = (await screen.findByText('Recovery')).parentElement as HTMLElement;
    expect(within(recovery).getByText('70')).toBeInTheDocument();
    const rejection = screen.getByText('Salt rejection').parentElement as HTMLElement;
    expect(within(rejection).getByText('97.76')).toBeInTheDocument();
    const dp = screen.getByText('Differential pressure').parentElement as HTMLElement;
    expect(within(dp).getByText('1.7')).toBeInTheDocument();
  });

  it('puts a server field error next to the field', async () => {
    stubFetch();
    const user = userEvent.setup();
    renderWithProviders(<CalculatorsPage />, { preloaded: state });

    const permeate = await screen.findByLabelText(/permeate flow/i);
    await user.clear(permeate);
    await user.type(permeate, '80');
    await user.click(screen.getByRole('button', { name: /^calculate$/i }));

    expect(await screen.findByText('Permeate flow must be less than feed flow')).toBeInTheDocument();
  });

  it('converts a dose into a pump setpoint', async () => {
    stubFetch();
    const user = userEvent.setup();
    renderWithProviders(<CalculatorsPage />, { preloaded: state });

    await user.click(await screen.findByRole('tab', { name: /chemical dosing/i }));
    await user.type(screen.getByLabelText(/^strength/i), '50');
    await user.type(screen.getByLabelText(/^density/i), '1.27');
    await user.click(screen.getByRole('button', { name: /calculate dosing/i }));

    // 3 mg/L × 60 m³/h = 180 g/h product → 0.18 kg/h ÷ 1.27 = 0.142 L/h
    expect(await screen.findByText(/dosing pump setpoint/i)).toBeInTheDocument();
    expect(screen.getByText('0.142')).toBeInTheDocument();
  });
});
