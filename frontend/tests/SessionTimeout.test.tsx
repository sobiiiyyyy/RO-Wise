import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionTimeout } from '@/features/session/SessionTimeout';
import { RequireAuth } from '@/components/RequireAuth';
import { authenticatedState, renderWithProviders } from './utils/render';

function LoginMarker() {
  const state = useLocation().state as { noticeTitle?: string } | null;
  return <p>login-marker {state?.noticeTitle}</p>;
}

const fetchMock = vi.fn(async (_input: RequestInfo | URL) => Response.json({ data: { loggedOut: true } }));

function renderTimeout(idleMs: number, warningMs: number) {
  vi.stubGlobal('fetch', fetchMock);
  return renderWithProviders(<div />, {
    route: '/',
    preloaded: authenticatedState(),
    routes: (
      <Routes>
        <Route
          path="/"
          element={
            <RequireAuth>
              <SessionTimeout idleMs={idleMs} warningMs={warningMs} />
            </RequireAuth>
          }
        />
        <Route path="/login" element={<LoginMarker />} />
      </Routes>
    ),
  });
}

afterEach(() => {
  vi.useRealTimers();
  fetchMock.mockClear();
});

describe('SessionTimeout', () => {
  it('warns after the idle period, counts down, then signs out', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const { store } = renderTimeout(10 * 60_000, 30_000);

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    await act(async () => vi.advanceTimersByTimeAsync(10 * 60_000 + 300));
    expect(screen.getByRole('alertdialog', { name: /inactive for too long/i })).toBeInTheDocument();
    expect(screen.getByText('0:30')).toBeInTheDocument();

    await act(async () => vi.advanceTimersByTimeAsync(15_000));
    expect(screen.getByText('0:15')).toBeInTheDocument();

    await act(async () => vi.advanceTimersByTimeAsync(15_500));
    vi.useRealTimers();
    expect(await screen.findByText(/login-marker signed out for your security/i)).toBeInTheDocument();
    expect(store.getState().auth.status).toBe('anonymous');
    expect(store.getState().auth.endedReason).toBe('idle');
    const urls = fetchMock.mock.calls.map(([input]) => (input instanceof Request ? input.url : String(input)));
    expect(urls.some((url) => url.endsWith('/auth/logout'))).toBe(true);
  });

  it('"Stay signed in" dismisses the warning and keeps the session', async () => {
    const { store } = renderTimeout(200, 5_000);
    const user = userEvent.setup();

    const stay = await screen.findByRole('button', { name: /stay signed in/i }, { timeout: 2000 });
    await user.click(stay);

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(store.getState().auth.status).toBe('authenticated');
  });

  it('activity before the deadline resets the idle clock', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    renderTimeout(60_000, 10_000);

    await act(async () => vi.advanceTimersByTimeAsync(50_000));
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    });
    await act(async () => vi.advanceTimersByTimeAsync(50_000));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    await act(async () => vi.advanceTimersByTimeAsync(11_000));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });
});
