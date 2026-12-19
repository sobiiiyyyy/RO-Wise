import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, LogOut } from 'lucide-react';
import { passwordPolicy } from '@ro-wise/shared';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectCurrentUser, signedOut } from '@/features/auth/authSlice';
import { useChangePasswordMutation, useLogoutMutation } from '@/features/auth/api';
import { BrandMark } from '@/components/layout/Brand';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { ApiError, fieldErrorsFrom } from '@/lib/errors';
import { PasswordRules } from '@/components/ui/PasswordRules';

/**
 * Change password — mandatory after an administrator issues a temporary password,
 * and available to every user from the account menu.
 *
 * A successful change ends every session (server rule), so the user signs in again
 * with the new password.
 */
export function ChangePasswordPage() {
  const user = useAppSelector(selectCurrentUser);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [changePassword, { isLoading }] = useChangePasswordMutation();
  const [logout] = useLogoutMutation();

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);

  const forced = Boolean(user?.mustChangePassword);
  const policyOk = passwordPolicy.safeParse(next).success;
  const matches = next.length > 0 && next === confirm;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!policyOk) return setError('The new password does not meet the requirements.');
    if (!matches) return setError('The two new passwords do not match.');
    if (next === current) return setError('Choose a password different from the current one.');

    try {
      await changePassword({ currentPassword: current, newPassword: next }).unwrap();
      dispatch(signedOut());
      navigate('/login', {
        replace: true,
        state: { notice: 'Your password was changed. Sign in with your new password.' },
      });
    } catch (caught) {
      const fields = fieldErrorsFrom(caught);
      setError(fields.newPassword ?? ApiError.from(caught).message);
    }
  }

  async function signOut() {
    try {
      await logout().unwrap();
    } catch {
      // local sign-out still happens
    }
    dispatch(signedOut());
    navigate('/login', { replace: true });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <BrandMark />
        </div>
        <div className="rounded-xl border border-ink-200 bg-white p-7 shadow-lift">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600 ring-1 ring-brand-100">
            <KeyRound className="h-5 w-5" aria-hidden />
          </span>
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-ink-900">
            {forced ? 'Set your own password' : 'Change password'}
          </h1>
          <p className="mt-1 text-sm text-ink-500">
            {forced
              ? `Welcome${user ? `, ${user.fullName}` : ''}. You signed in with a temporary password — choose a new one to continue.`
              : 'Changing your password signs you out on every device.'}
          </p>

          <form onSubmit={submit} noValidate className="mt-6 space-y-4">
            {error ? (
              <Alert tone="danger" title="Not changed">
                {error}
              </Alert>
            ) : null}
            <Field label={forced ? 'Temporary password' : 'Current password'} htmlFor="currentPassword" required>
              <Input id="currentPassword" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </Field>
            <Field label="New password" htmlFor="newPassword" required>
              <Input id="newPassword" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
            </Field>
            <PasswordRules value={next} />
            <Field
              label="Confirm new password"
              htmlFor="confirmPassword"
              required
              error={confirm.length > 0 && !matches ? 'Passwords do not match' : undefined}
            >
              <Input id="confirmPassword" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </Field>
            <Button type="submit" className="w-full" loading={isLoading} disabled={!current || !policyOk || !matches}>
              {forced ? 'Set password and continue' : 'Change password'}
            </Button>
          </form>
        </div>
        <div className="mt-4 flex justify-center">
          {forced ? (
            <button type="button" onClick={() => void signOut()} className="inline-flex items-center gap-1.5 text-xs text-ink-500 hover:text-ink-800">
              <LogOut className="h-3.5 w-3.5" aria-hidden />
              Sign out
            </button>
          ) : (
            <button type="button" onClick={() => navigate(-1)} className="text-xs text-ink-500 hover:text-ink-800">
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
