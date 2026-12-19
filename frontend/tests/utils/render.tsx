import type { ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import type { AuthUser } from '@ro-wise/shared';
import { createStore, type PreloadedState } from '@/app/store';

/**
 * Renders a component inside the providers it expects.
 *
 * Accepts a preloaded auth state so a test can start "already signed in" without
 * driving the login form every time.
 */
export function renderWithProviders(
  ui: ReactElement,
  options: { route?: string; preloaded?: PreloadedState; routes?: ReactNode } = {}
) {
  const store = createStore(options.preloaded);
  const { route = '/', routes } = options;

  const tree = (
    <Provider store={store}>
      <MemoryRouter initialEntries={[route]}>{routes ?? ui}</MemoryRouter>
    </Provider>
  );

  return { store, ...render(tree) };
}

/** A fully-typed user fixture; override only the fields a test cares about. */
export function testUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'operator@ro-wise.local',
    fullName: 'Operator User',
    globalRole: 'user',
    status: 'active',
    permissions: ['plant:read', 'reading:read', 'reading:create'],
    plants: [
      {
        plantId: '22222222-2222-4222-8222-222222222222',
        code: 'RW-KHI-01',
        name: 'Karachi Industrial RO-1',
        role: 'operator',
      },
    ],
    lastLoginAt: null,
    mustChangePassword: false,
    ...overrides,
  };
}

export function authenticatedState(user: AuthUser = testUser()) {
  return {
    auth: {
      // secrets-allow: obviously fake fixture token used only in component tests
      accessToken: 'test-access-token',
      user,
      status: 'authenticated' as const,
    },
  };
}

/** Convenience: an authenticated state with an explicit permission set. */
export function stateWithPermissions(permissions: AuthUser['permissions'], overrides: Partial<AuthUser> = {}) {
  return authenticatedState(testUser({ ...overrides, permissions }));
}
