import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { Permission } from '@ro-wise/shared';
import { useHasPermission } from '@/features/auth/hooks';
import { useSessionStatus } from '@/features/auth/hooks';
import { FullPageSpinner } from '@/components/ui/Spinner';
import { useAppSelector } from '@/app/hooks';
import { selectCurrentUser, type SessionEndReason } from '@/features/auth/authSlice';
import { IDLE_TIMEOUT_MINUTES } from '@ro-wise/shared';
import { ForbiddenPage } from '@/pages/ForbiddenPage';

/**
 * Route guards.
 *
 * `RequireAuth` decides *whether there is a session*; `RequirePermission` decides
 * whether that session may see this route. Hiding a link is not a control — the same
 * permission is enforced by the API — so this only prevents a confusing dead end.
 */

const END_NOTICES: Record<SessionEndReason, { notice: string; noticeTitle: string; noticeTone: 'warning' | 'info' }> = {
  expired: {
    notice: 'Your session ended for security reasons. Sign in again to continue.',
    noticeTitle: 'Session expired',
    noticeTone: 'warning',
  },
  idle: {
    notice: `You were signed out after ${IDLE_TIMEOUT_MINUTES} minutes of inactivity. Sign in again to continue.`,
    noticeTitle: 'Signed out for your security',
    noticeTone: 'warning',
  },
  email: {
    notice: 'Sign in with your new address. The verification code will be sent there.',
    noticeTitle: 'E-mail changed',
    noticeTone: 'info',
  },
  everywhere: {
    notice: 'You were signed out on every device.',
    noticeTitle: 'Signed out everywhere',
    noticeTone: 'info',
  },
};

export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useSessionStatus();
  const user = useAppSelector(selectCurrentUser);
  const location = useLocation();
  const endedReason = useAppSelector((state) => state.auth.endedReason);

  if (status === 'restoring') return <FullPageSpinner />;

  if (status !== 'authenticated') {
    // Remember where they were headed so login can send them back there.
    const from = location.pathname + location.search;
    const notice = endedReason ? END_NOTICES[endedReason] : {};
    return <Navigate to="/login" replace state={{ from, ...notice }} />;
  }

  // An administrator-issued temporary password must be replaced before anything else.
  if (user?.mustChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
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
