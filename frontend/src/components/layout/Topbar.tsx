import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, ShieldCheck } from 'lucide-react';
import { GLOBAL_ROLE_LABELS } from '@ro-wise/shared';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectCurrentUser, signedOut } from '@/features/auth/authSlice';
import { useLogoutMutation } from '@/features/auth/api';

/** Top bar: current identity and the one action that must always be reachable. */
export function Topbar() {
  const user = useAppSelector(selectCurrentUser);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [logout] = useLogoutMutation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleLogout() {
    setBusy(true);
    try {
      await logout().unwrap();
    } catch {
      // A failed logout still clears local state: the cookie is scoped to the auth
      // path and will expire on its own; refusing to sign out locally would be worse.
    } finally {
      dispatch(signedOut());
      setBusy(false);
      navigate('/login', { replace: true });
    }
  }

  const initials = user?.fullName
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <header className="flex h-16 items-center justify-between border-b border-ink-200/70 bg-white/70 px-5 backdrop-blur dark:border-ink-700/60 dark:bg-ink-900/60">
      <div className="text-xs text-ink-500 dark:text-ink-400">
        {user ? `${user.plants.length} plant${user.plants.length === 1 ? '' : 's'} in scope` : null}
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-ink-200/50 dark:hover:bg-ink-700/50"
          aria-expanded={open}
          aria-haspopup="menu"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600/15 text-xs font-semibold text-brand-700 dark:text-brand-300">
            {initials || <ShieldCheck className="h-4 w-4" aria-hidden />}
          </span>
          <span className="hidden text-left sm:block">
            <span className="block text-xs font-medium leading-none">{user?.fullName}</span>
            <span className="mt-1 block text-[10px] text-ink-500 dark:text-ink-400">
              {user ? GLOBAL_ROLE_LABELS[user.globalRole] : ''}
            </span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-ink-400" aria-hidden />
        </button>

        {open ? (
          <div
            role="menu"
            className="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-ink-200 bg-white p-3 shadow-lg dark:border-ink-700 dark:bg-ink-800"
          >
            <p className="text-xs font-medium">{user?.fullName}</p>
            <p className="mt-0.5 truncate text-[11px] text-ink-500 dark:text-ink-400">
              {user?.email}
            </p>
            <p className="mt-2 text-[11px] text-ink-500 dark:text-ink-400">
              {user?.permissions.length ?? 0} permissions · {user?.plants.length ?? 0} plants
            </p>
            <button
              type="button"
              onClick={handleLogout}
              disabled={busy}
              className="mt-3 flex w-full items-center gap-2 rounded-lg border border-ink-200 px-2.5 py-1.5 text-xs font-medium text-ink-700 hover:bg-ink-100 disabled:opacity-60 dark:border-ink-600 dark:text-ink-200 dark:hover:bg-ink-700"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden />
              {busy ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
