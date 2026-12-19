import { Outlet } from 'react-router-dom';
import { Topbar } from './Topbar';
import { SessionTimeout } from '@/features/session/SessionTimeout';

/** Authenticated application frame: top bar with navigation, then routed content. */
export function AppLayout() {
  return (
    <div className="flex min-h-screen min-w-0 flex-col">
      <SessionTimeout />
      <Topbar />
      <main className="mx-auto w-full max-w-[1400px] flex-1 animate-fade-up px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
      <footer className="mx-auto flex w-full max-w-[1400px] flex-wrap justify-between gap-2 px-4 pb-6 text-[11px] text-ink-500 sm:px-6 lg:px-8">
        <span>RO-Wise · AI-assisted RO water treatment &amp; chemical dosing management</span>
        <span>Decision support only. RO-Wise never controls pumps or dosing equipment.</span>
      </footer>
    </div>
  );
}
