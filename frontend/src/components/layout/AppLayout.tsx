import { Outlet, useLocation } from 'react-router-dom';
import { Topbar } from './Topbar';
import { SessionTimeout } from '@/features/session/SessionTimeout';

/** Authenticated application frame: top bar with navigation, then routed content. */
export function AppLayout() {
  const { pathname } = useLocation();
  return (
    <div className="flex min-h-screen min-w-0 flex-col">
      <SessionTimeout />
      <Topbar />
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {/* Keyed so every page fades in, not only the first. Reduced motion turns it off in index.css. */}
        <div key={pathname} className="animate-fade-up">
          <Outlet />
        </div>
      </main>
      <footer className="mx-auto flex w-full max-w-[1400px] flex-wrap justify-between gap-2 px-4 pb-6 text-[11px] text-ink-500 sm:px-6 lg:px-8">
        <span>RO-Wise · AI-assisted RO water treatment &amp; chemical dosing management</span>
        <span>Decision support only. RO-Wise never controls pumps or dosing equipment.</span>
      </footer>
    </div>
  );
}
