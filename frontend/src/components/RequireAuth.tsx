import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { Permission } from '@ro-wise/shared';
import { useHasPermission } from '@/features/auth/hooks';
import { useSessionStatus } from '@/features/auth/hooks';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { ForbiddenPage } from '@/pages/ForbiddenPage';

/**
 * Route guards.
 *
 * `RequireAuth` decides *whether there is a session*; `RequirePermission` decides
 * whether that session may see this route. Hiding a link is not a control — the same
 * permission is enforced by the API — so this only prevents a confusing dead end.
 */

export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useSessionStatus();
  const location = useLocation();

  if (status === 'restoring') return <FullPageSpinner />;

  if (status !== 'authenticated') {
    // Remember where they were headed so login can send them back there.
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <>{children}</>;
}

export function RequirePermission({
  permission,
  children,
}: {
  permission: Permission | Permission[];
  children: ReactNode;
}) {
  const allowed = useHasPermission(permission);
  if (!allowed) return <ForbiddenPage />;
  return <>{children}</>;
}
