import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { RequireAuth, RequirePermission } from '@/components/RequireAuth';
import { renderWithProviders, authenticatedState } from './utils/render';

function ProtectedRoutes({ permission }: { permission?: 'user:manage' }) {
  return (
    <Routes>
      <Route path="/login" element={<p>login-screen</p>} />
      <Route
        path="/"
        element={
          <RequireAuth>
            {permission ? (
              <RequirePermission permission={permission}>
                <p>secret-content</p>
              </RequirePermission>
            ) : (
              <p>secret-content</p>
            )}
          </RequireAuth>
        }
      />
    </Routes>
  );
}

const anonymous = {
  auth: { accessToken: null, user: null, status: 'anonymous' as const },
};

const restoring = {
  auth: { accessToken: null, user: null, status: 'restoring' as const },
};

describe('RequireAuth', () => {
  it('redirects an anonymous visitor to the login screen', () => {
    renderWithProviders(<div />, {
      route: '/',
      preloaded: anonymous,
      routes: <ProtectedRoutes />,
    });

    expect(screen.getByText('login-screen')).toBeInTheDocument();
  });

  it('shows a loader while the session is still being restored', () => {
    renderWithProviders(<div />, {
      route: '/',
      preloaded: restoring,
      routes: <ProtectedRoutes />,
    });

    expect(screen.getByText(/restoring session/i)).toBeInTheDocument();
    // Do not flash the login form at a user who may already be signed in.
    expect(screen.queryByText('login-screen')).not.toBeInTheDocument();
  });

  it('renders the protected content for an authenticated user', () => {
    renderWithProviders(<div />, {
      route: '/',
      preloaded: authenticatedState(),
      routes: <ProtectedRoutes />,
    });

    expect(screen.getByText('secret-content')).toBeInTheDocument();
  });
});

describe('RequirePermission', () => {
  it('renders the 403 page when the permission is missing', () => {
    renderWithProviders(<div />, {
      route: '/',
      preloaded: authenticatedState(), // an operator has no user:manage
      routes: <ProtectedRoutes permission="user:manage" />,
    });

    expect(screen.getByText(/do not have access/i)).toBeInTheDocument();
    expect(screen.queryByText('secret-content')).not.toBeInTheDocument();
  });
});
