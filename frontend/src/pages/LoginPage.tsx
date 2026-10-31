import { Navigate } from 'react-router-dom';
import { Droplets } from 'lucide-react';
import { LoginForm } from '@/features/auth/components/LoginForm';
import { useSessionStatus } from '@/features/auth/hooks';

/** Unauthenticated entry point. */
export function LoginPage() {
  const status = useSessionStatus();

  if (status === 'authenticated') return <Navigate to="/" replace />;

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg">
            <Droplets className="h-6 w-6" aria-hidden />
          </span>
          <h1 className="text-xl font-semibold tracking-tight">RO-Wise</h1>
          <p className="text-xs text-ink-500 dark:text-ink-400">
            Reverse osmosis operations &amp; chemical dosing management
          </p>
        </div>

        <div className="rounded-2xl border border-ink-200/80 bg-white/90 p-6 shadow-sm backdrop-blur dark:border-ink-700/70 dark:bg-ink-800/80">
          <h2 className="mb-4 text-sm font-semibold">Sign in to your account</h2>
          <LoginForm />
        </div>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-ink-500 dark:text-ink-400">
          Access is limited to authorised plant personnel. All sign-in attempts are recorded
          in the audit log.
        </p>
      </div>
    </div>
  );
}
