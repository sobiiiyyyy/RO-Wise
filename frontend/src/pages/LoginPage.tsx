import { Navigate } from 'react-router-dom';
import { Beaker, FlaskConical, Gauge, ShieldCheck } from 'lucide-react';
import { LoginForm } from '@/features/auth/components/LoginForm';
import { useSessionStatus } from '@/features/auth/hooks';
import { BrandMark } from '@/components/layout/Brand';
import { ProcessView } from '@/components/three/ProcessView';
import { ChemieLogo3D } from '@/components/three/ChemieLogo3D';

const HIGHLIGHTS = [
  { icon: FlaskConical, title: 'Traceable lab records', text: 'Immutable readings with a full audit trail.' },
  { icon: Gauge, title: 'Validated calculations', text: 'Recovery, rejection, ΔP and dosing from one engine.' },
  { icon: Beaker, title: 'Chemical stock', text: 'Ledger-based inventory with reorder alerts.' },
  { icon: ShieldCheck, title: 'Plant-scoped access', text: 'Five roles, enforced by the API on every request.' },
];

/** Unauthenticated entry point. */
export function LoginPage() {
  const status = useSessionStatus();

  if (status === 'authenticated') return <Navigate to="/" replace />;

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-rail text-white lg:flex lg:flex-col lg:p-12">
        <div aria-hidden className="pointer-events-none absolute -right-40 -top-40 h-[30rem] w-[30rem] rounded-full bg-brand-600/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-20 h-[26rem] w-[26rem] rounded-full bg-brand-400/15 blur-3xl" />

        <div className="relative">
          <BrandMark inverted />
        </div>

        <div className="relative mt-10 max-w-lg">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-400">Reverse osmosis operations</p>
          <h1 className="mt-3 text-[32px] font-semibold leading-[1.15] tracking-tight">
            One console for water quality, chemicals and RO performance.
          </h1>
        </div>

        {/* Live 3D RO vessel: feed in, permeate and concentrate out. Follows the pointer. */}
        <div className="relative -mx-12 min-h-[240px] flex-1">
          <ProcessView recovery={0.72} rejection={0.985} />
          <div className="pointer-events-none absolute inset-x-12 bottom-2 flex justify-between text-[10px] font-semibold uppercase tracking-[0.14em]">
            <span className="text-indigo-300">Feed</span>
            <span className="text-brand-300">Permeate ↗</span>
            <span className="text-violet-300">Concentrate ↘</span>
          </div>
        </div>

        <ul className="relative mt-6 grid grid-cols-2 gap-x-6 gap-y-4">
          {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] ring-1 ring-white/10">
                <Icon className="h-4 w-4 text-brand-400" aria-hidden />
              </span>
              <div>
                <p className="text-[13px] font-semibold text-ink-100">{title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-400">{text}</p>
              </div>
            </li>
          ))}
        </ul>

      </aside>

      <main className="flex items-center justify-center bg-white px-6 py-12">
        <div className="w-full max-w-sm">
          {/* Client logo, in real-time 3D: turns gently and follows the pointer. */}
          <ChemieLogo3D variant="lockup" className="mx-auto mb-8 h-44 w-full max-w-[280px]" />

          <h2 className="text-2xl font-semibold tracking-tight text-ink-900">Sign in to your account</h2>
          <p className="mb-8 mt-1.5 text-sm text-ink-500">Use the credentials issued by your plant administrator.</p>

          <LoginForm />

          <p className="mt-8 flex items-start gap-2 border-t border-ink-100 pt-5 text-xs leading-relaxed text-ink-500">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" aria-hidden />
            Access is limited to authorised plant personnel. Every sign-in attempt is recorded in the audit log.
          </p>
        </div>
      </main>
    </div>
  );
}
