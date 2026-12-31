import { afterAll, afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import type { ManagedUser } from '@ro-wise/shared';
import { api } from '@/api/baseApi';
import { credentialsReceived, selectEndedReason, signedOut } from '@/features/auth/authSlice';
import { ChangeOwnName } from '@/features/users/components/ChangeOwnName';
import { ChangeOwnEmail } from '@/features/users/components/ChangeOwnEmail';
import { StaffCard } from '@/features/users/components/StaffCard';
import { store } from '@/store';

const ACCOUNT: ManagedUser = {
  id: '44444444-4444-4444-8444-444444444444',
  email: 'operator@ro-wise.local',
  fullName: 'Operator User',
  globalRole: 'user',
  status: 'active',
  mustChangePassword: false,
  tempPasswordExpiresAt: null,
  lastLoginAt: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  plants: [],
};

let sent: { path: string; method: string; body: unknown }[];

beforeEach(() => {
  sent = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const request = input as Request;
    const raw = await request.clone().text();
    const path = new URL(request.url).pathname.replace('/api/v1', '');
    sent.push({ path, method: request.method, body: raw ? JSON.parse(raw) : undefined });
    const data = path.endsWith('/reset-credentials')
      ? { user: ACCOUNT, delivery: { status: 'sent', message: 'sent' } }
      : path === '/users/me/email'
        ? { challengeId: '55555555-5555-4555-8555-555555555555', newEmail: 'owner@example.org', delivery: 'email' }
        : { ...ACCOUNT, email: 'owner@example.org', ...(raw ? JSON.parse(raw) : {}) };
    return new Response(JSON.stringify({ data }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
});

afterEach(() => {
  store.dispatch(api.util.resetApiState());
});

// React Native's press and spinner animations finish on timers after the last assertion.
afterAll(() => new Promise<void>((resolve) => setTimeout(resolve, 200)));

it('changes a staff e-mail and sends a new password to it', async () => {
  const onIssued = jest.fn();
  await render(
    <Provider store={store}>
      <StaffCard account={ACCOUNT} isMe={false} busy={false} onStatus={() => {}} onReset={() => {}} onIssued={onIssued} />
    </Provider>
  );
  await fireEvent.press(screen.getByLabelText('Edit Operator User'));
  await fireEvent.changeText(screen.getByTestId('staff-email'), 'real@example.org');
  await fireEvent.press(screen.getByText('Save changes'));

  await waitFor(() => expect(onIssued).toHaveBeenCalled());
  expect(sent).toEqual([
    { path: `/users/${ACCOUNT.id}`, method: 'PATCH', body: { fullName: 'Operator User', email: 'real@example.org' } },
    { path: `/users/${ACCOUNT.id}/reset-credentials`, method: 'POST', body: undefined },
  ]);
});

it('rejects a malformed address without calling the server', async () => {
  await render(
    <Provider store={store}>
      <StaffCard account={ACCOUNT} isMe={false} busy={false} onStatus={() => {}} onReset={() => {}} onIssued={() => {}} />
    </Provider>
  );
  await fireEvent.press(screen.getByLabelText('Edit Operator User'));
  await fireEvent.changeText(screen.getByTestId('staff-email'), 'not-an-address');
  await fireEvent.press(screen.getByText('Save changes'));
  expect(await screen.findByText(/valid e-mail/i)).toBeTruthy();
  expect(sent).toEqual([]);
});

it('changes the administrator’s own name in the session as well', async () => {
  store.dispatch(
    credentialsReceived({
      accessToken: 'test-token',
      user: { ...ACCOUNT, globalRole: 'super_admin', permissions: ['user:manage'] },
    })
  );
  const onDone = jest.fn();
  await render(
    <Provider store={store}>
      <ChangeOwnName onDone={onDone} />
    </Provider>
  );
  await fireEvent.changeText(screen.getByTestId('own-name'), 'Sohaib Ahmed');
  await fireEvent.press(screen.getByText('Save name'));

  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(sent).toEqual([
    { path: `/users/${ACCOUNT.id}`, method: 'PATCH', body: { fullName: 'Sohaib Ahmed' } },
  ]);
  expect(store.getState().auth.user?.fullName).toBe('Sohaib Ahmed');
  store.dispatch(signedOut());
});

it('changes the administrator’s own e-mail only after the code, then signs out', async () => {
  store.dispatch(
    credentialsReceived({
      accessToken: 'test-token',
      user: { ...ACCOUNT, globalRole: 'super_admin', permissions: ['user:manage'] },
    })
  );
  await render(
    <Provider store={store}>
      <ChangeOwnEmail onCancel={() => {}} />
    </Provider>
  );
  await fireEvent.changeText(screen.getByTestId('email-change-new'), 'owner@example.org');
  await fireEvent.changeText(screen.getByTestId('email-change-password'), 'RoWise@2026');
  await fireEvent.press(screen.getByText('Send code'));
  await fireEvent.changeText(await screen.findByTestId('email-change-code'), '123456');

  await waitFor(() => expect(selectEndedReason(store.getState())).toBe('email'));
  expect(sent.at(-1)).toMatchObject({ path: '/users/me/email/verify', body: { code: '123456' } });
  store.dispatch(signedOut());
});
