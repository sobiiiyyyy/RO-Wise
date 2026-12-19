import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';
import { renderWithProviders } from './utils/render';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const calls: { url: string; body: unknown }[] = [];

function stubFetch(handler: (url: string, body: unknown) => Response) {
  calls.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(String(input), init);
      const text = await request.clone().text();
      const body = text ? JSON.parse(text) : undefined;
      calls.push({ url: request.url, body });
      return handler(request.url, body);
    })
  );
}

function LoginMarker() {
  const state = useLocation().state as { noticeTitle?: string } | null;
  return <p>login-marker {state?.noticeTitle}</p>;
}

function renderPage() {
  return renderWithProviders(<div />, {
    route: '/forgot-password',
    preloaded: { auth: { accessToken: null, user: null, status: 'anonymous' } },
    routes: (
      <Routes>
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/login" element={<LoginMarker />} />
      </Routes>
    ),
  });
}

const GENERIC = 'If that e-mail belongs to an RO-Wise account, a verification code is on its way.';

describe('ForgotPasswordPage', () => {
  it('walks e-mail → code → new password and returns to sign-in', async () => {
    stubFetch((url) => {
      if (url.endsWith('/auth/forgot-password'))
        return json({ data: { message: GENERIC, resendAfterSeconds: 60, expiresInSeconds: 600 } });
      if (url.endsWith('/auth/forgot-password/verify'))
        return json({ data: { resetToken: 'reset-token-fixture', expiresInSeconds: 600 } });
      if (url.endsWith('/auth/reset-password')) return json({ data: { message: 'ok' } });
      return json({}, 404);
    });
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/work e-mail/i), 'operator@ro-wise.local');
    await user.click(screen.getByRole('button', { name: /send verification code/i }));

    expect(await screen.findByText(new RegExp(GENERIC.slice(0, 30)))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resend in/i })).toBeDisabled();

    // Typing the sixth digit submits automatically.
    await user.click(screen.getByLabelText(/digit 1/i));
    await user.keyboard('482913');

    const newPassword = await screen.findByLabelText(/^new password/i);
    expect(calls.find((c) => c.url.endsWith('/verify'))?.body).toEqual({
      email: 'operator@ro-wise.local',
      code: '482913',
    });

    const strong = 'Ocean-Brine-Valve-77'; // secrets-allow: test fixture
    await user.type(newPassword, strong);
    await user.type(screen.getByLabelText(/confirm new password/i), strong);
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    expect(await screen.findByText(/login-marker password reset/i)).toBeInTheDocument();
    expect(calls.find((c) => c.url.endsWith('/reset-password'))?.body).toEqual({
      resetToken: 'reset-token-fixture',
      newPassword: strong,
    });
  });

  it('shows the server error and clears the boxes when the code is wrong', async () => {
    stubFetch((url) => {
      if (url.endsWith('/auth/forgot-password'))
        return json({ data: { message: GENERIC, resendAfterSeconds: 60, expiresInSeconds: 600 } });
      return json({ error: { code: 'INVALID_CODE', message: 'The code is incorrect or has expired.' } }, 400);
    });
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/work e-mail/i), 'someone@example.com');
    await user.click(screen.getByRole('button', { name: /send verification code/i }));
    await user.click(await screen.findByLabelText(/digit 1/i));
    await user.keyboard('000000');

    expect(await screen.findByText(/incorrect or has expired/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/digit 1/i)).toHaveValue(''));
    expect(screen.queryByLabelText(/^new password/i)).not.toBeInTheDocument();
  });

  it('rejects an invalid e-mail without calling the server', async () => {
    stubFetch(() => json({}));
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/work e-mail/i), 'not-an-email');
    await user.click(screen.getByRole('button', { name: /send verification code/i }));

    expect(await screen.findByText(/valid e-mail/i)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});
