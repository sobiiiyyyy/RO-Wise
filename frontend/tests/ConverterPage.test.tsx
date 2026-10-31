import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ConverterPage } from '@/pages/ConverterPage';
import { renderWithProviders, stateWithPermissions } from './utils/render';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const CATEGORIES = [
  {
    key: 'pressure',
    label: 'Pressure',
    baseUnit: 'Pa',
    units: [
      { unit: 'Pa', label: 'pascal' },
      { unit: 'bar', label: 'bar' },
      { unit: 'psi', label: 'pound per square inch' },
    ],
  },
  {
    key: 'temperature',
    label: 'Temperature',
    baseUnit: 'K',
    units: [
      { unit: 'degC', label: 'degree Celsius' },
      { unit: 'degF', label: 'degree Fahrenheit' },
      { unit: 'K', label: 'kelvin' },
    ],
  },
];

function stubFetch(handler?: (body: { from: string; to: string; value: number }) => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);

      if (url.includes('/calculations/units')) return json({ data: CATEGORIES });

      if (url.includes('/calculations/convert')) {
        const raw = input instanceof Request ? await input.clone().text() : String(init?.body ?? '{}');
        const body = JSON.parse(raw) as { from: string; to: string; value: number };
        if (handler) return handler(body);

        // Minimal local conversion so the test does not hard-code a result.
        const result =
          body.from === 'bar' && body.to === 'psi' ? body.value * 14.503773773 : body.value;
        return json({
          data: { ...body, result, category: body.from === 'bar' ? 'pressure' : 'temperature' },
        });
      }

      return json({ data: [] });
    })
  );
}

const operatorState = stateWithPermissions(['plant:read', 'reading:read', 'calculation:run']);

describe('ConverterPage', () => {
  it('renders the quantity and unit selectors', async () => {
    stubFetch();
    renderWithProviders(<ConverterPage />, { preloaded: operatorState });

    expect(await screen.findByLabelText(/quantity/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^from$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^to$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /convert/i })).toBeInTheDocument();
  });

  it('converts 1 bar to psi and shows the result', async () => {
    const user = userEvent.setup();
    stubFetch();
    renderWithProviders(<ConverterPage />, { preloaded: operatorState });

    await screen.findByRole('button', { name: /convert/i });

    // Choose the units explicitly — the page defaults to the category's first pair.
    await user.selectOptions(screen.getByLabelText(/^from$/i), 'bar');
    await user.selectOptions(screen.getByLabelText(/^to$/i), 'psi');
    await user.click(screen.getByRole('button', { name: /convert/i }));

    // The result appears twice: the headline figure and the equation beneath it.
    await waitFor(() => expect(screen.getAllByText(/14\.503/).length).toBeGreaterThan(0));
    expect(screen.getByText(/Quantity: Pressure/i)).toBeInTheDocument();
  });

  it('swaps the units', async () => {
    const user = userEvent.setup();
    stubFetch();
    renderWithProviders(<ConverterPage />, { preloaded: operatorState });

    await screen.findByRole('button', { name: /swap/i });
    await user.selectOptions(screen.getByLabelText(/^from$/i), 'bar');
    await user.selectOptions(screen.getByLabelText(/^to$/i), 'psi');

    await user.click(screen.getByRole('button', { name: /swap/i }));

    expect(screen.getByLabelText(/^from$/i)).toHaveValue('psi');
    expect(screen.getByLabelText(/^to$/i)).toHaveValue('bar');
  });

  it('switches category and resets the unit list', async () => {
    const user = userEvent.setup();
    stubFetch();
    renderWithProviders(<ConverterPage />, { preloaded: operatorState });

    await user.selectOptions(await screen.findByLabelText(/quantity/i), 'temperature');

    await waitFor(() => expect(screen.getByLabelText(/^from$/i)).toHaveValue('degC'));
    expect(screen.getByLabelText(/^to$/i)).toHaveValue('degF');
  });

  it('shows the API error when a conversion is rejected', async () => {
    const user = userEvent.setup();
    stubFetch(() =>
      json(
        { error: { code: 'VALIDATION_FAILED', message: 'bar and mg/L measure different quantities' } },
        422
      )
    );
    renderWithProviders(<ConverterPage />, { preloaded: operatorState });

    await screen.findByRole('button', { name: /convert/i });
    await user.click(screen.getByRole('button', { name: /convert/i }));

    expect(await screen.findByText(/different quantities/i)).toBeInTheDocument();
  });
});
