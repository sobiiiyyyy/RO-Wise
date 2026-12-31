import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, KeyRound, LogOut, Mail, MonitorX, Pencil, ShieldCheck } from 'lucide-react';
import { GLOBAL_ROLE_LABELS, PLANT_ROLE_LABELS } from '@ro-wise/shared';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectCurrentUser, signedOut } from '@/features/auth/authSlice';
import { useLogoutAllMutation, useLogoutMutation } from '@/features/auth/api';
import { useHasPermission } from '@/features/auth/hooks';
import { ChangeEmailModal } from '@/features/users/components/ChangeEmailModal';
import { ChangeNameModal } from '@/features/users/components/ChangeNameModal';
import { BrandMark } from './Brand';
import { PrimaryNav } from './PrimaryNav';

/** Top bar: brand, primary navigation, and the account menu — always one click away. */
export function Topbar() {
  const user = useAppSelector(selectCurrentUser);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [logout] = useLogoutMutation();
  const [logoutAll] = useLogoutAllMutation();
  const [open, setOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [nameOpen, setNameOpen] = useState(false);
  const canEditSelf = useHasPermission('user:manage');
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close the account menu on an outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function handleLogout() {
    setBusy(true);
    try {
      await logout().unwrap();
    } catch {
      // A failed logout still clears local state: refusing to sign out locally would be worse.
    } finally {
      dispatch(signedOut());
      setBusy(false);
      navigate('/login', { replace: true });
    }
  }

  async function handleLogoutAll() {
    setBusy(true);
    try {
      await logoutAll().unwrap();
    } catch {
      // fall through to a local sign-out
    } finally {
      dispatch(signedOut('everywhere'));
      setBusy(false);
    }
  }

  const initials = user?.fullName
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 border-b border-ink-200/80 bg-ink-50/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-[1400px] items-center gap-4 px-4 sm:px-6 lg:px-8">
        <div className="shrink-0">
          <BrandMark />
        </div>

        <PrimaryNav className="hidden min-w-0 flex-1 justify-center lg:flex" />

        <div className="ml-auto flex shrink-0 items-center gap-3 lg:ml-0">
          {user ? (
            <span className="hidden items-center gap-1.5 rounded-md border border-ink-200 bg-white px-2 py-1 text-[11px] font-medium text-ink-600 2xl:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />
              {user.globalRole === 'super_admin'
                ? 'All plants'
                : `${user.plants.length} plant${user.plants.length === 1 ? '' : 's'} in scope`}
            </span>
          ) : null}

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setOpen((value) => !value)}
              className="flex items-center gap-2 rounded-xl py-1 pl-1 pr-2 text-sm transition hover:bg-white hover:shadow-soft"
              aria-expanded={open}
              aria-haspopup="menu"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-900 text-[11px] font-semibold text-white">
                {initials || <ShieldCheck className="h-4 w-4" aria-hidden />}
              </span>
              <span className="hidden text-left sm:block lg:hidden xl:block">
                <span className="block text-[13px] font-medium leading-none text-ink-900">
                  {user?.fullName}
                </span>
                <span className="mt-1 block text-[11px] leading-none text-ink-500">
                  {user ? GLOBAL_ROLE_LABELS[user.globalRole] : ''}
                </span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-ink-400" aria-hidden />
            </button>

            {open ? (
              <div
                role="menu"
                className="absolute right-0 z-20 mt-2 w-72 animate-fade-up rounded-xl border border-ink-200 bg-white p-1.5 shadow-pop"
              >
                <div className="px-3 py-2.5">
                  <p className="text-sm font-semibold text-ink-900">{user?.fullName}</p>
                  <p className="mt-0.5 truncate text-xs text-ink-500">{user?.email}</p>
                </div>
                {user && user.plants.length > 0 ? (
                  <div className="border-t border-ink-100 px-3 py-2.5">
                    <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-500">
                      Plant roles
                    </p>
                    <ul className="space-y-1">
                      {user.plants.map((plant) => (
                        <li
                          key={plant.plantId}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="truncate text-ink-700">{plant.name}</span>
                          <span className="shrink-0 text-ink-500">
                            {PLANT_ROLE_LABELS[plant.role]}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <div className="border-t border-ink-100 pt-1.5">
                  {canEditSelf ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpen(false);
                        setNameOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium text-ink-700 transition hover:bg-ink-100"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden />
                      Change name
                    </button>
                  ) : null}
                  {canEditSelf ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpen(false);
                        setEmailOpen(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium text-ink-700 transition hover:bg-ink-100"
                    >
                      <Mail className="h-3.5 w-3.5" aria-hidden />
                      Change e-mail
                    </button>
                  ) : null}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      navigate('/change-password');
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium text-ink-700 transition hover:bg-ink-100"
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden />
                    Change password
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    disabled={busy}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium text-ink-700 transition hover:bg-ink-100 disabled:opacity-60"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden />
                    {busy ? 'Signing out…' : 'Sign out'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogoutAll}
                    disabled={busy}
                    className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium text-danger transition hover:bg-danger/8 disabled:opacity-60"
                  >
                    <MonitorX className="h-3.5 w-3.5" aria-hidden />
                    Sign out of all devices
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Below lg the pills scroll horizontally on their own row. */}
      <PrimaryNav className="nav-scroll overflow-x-auto px-4 pb-2.5 sm:px-6 lg:hidden" />
      <ChangeNameModal open={nameOpen} onClose={() => setNameOpen(false)} />
      <ChangeEmailModal open={emailOpen} onClose={() => setEmailOpen(false)} />
    </header>
  );
}
