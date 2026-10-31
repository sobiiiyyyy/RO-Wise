import type { ReactElement, ReactNode } from 'react';
import { render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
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

export const authenticatedUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'operator@ro-wise.local',
  fullName: 'Imran Sheikh',
  globalRole: 'user' as const,
  status: 'active' as const,
  permissions: ['plant:read', 'reading:read', 'reading:create'] as const,
  plants: [
    {
      plantId: '22222222-2222-4222-8222-222222222222',
      code: 'RW-KHI-01',
      name: 'Karachi Industrial RO-1',
      role: 'operator' as const,
    },
  ],
  lastLoginAt: null,
};

export function authenticatedState() {
  return {
    auth: {
      accessToken: 'test-access-token',
      user: { ...authenticatedUser, permissions: [...authenticatedUser.permissions] },
      status: 'authenticated' as const,
    },
  };
}
