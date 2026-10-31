import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

/** Authenticated application frame: persistent navigation + routed content. */
export function AppLayout() {
  return (
    <div className="flex min-h-screen bg-ink-100 dark:bg-ink-900">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-6">
          <Outlet />
        </main>
        <footer className="px-5 pb-6 text-[11px] text-ink-500 dark:text-ink-400">
          RO-Wise · SZABIST University · BSCS Final Year Project 2026
        </footer>
      </div>
    </div>
  );
}
