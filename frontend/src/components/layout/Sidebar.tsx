import { NavLink } from 'react-router-dom';
import { Droplets } from 'lucide-react';
import { useHasPermission } from '@/features/auth/hooks';
import { NAV_ITEMS } from '@/app/navigation';
import { cn } from '@/lib/cn';

/** Sidebar navigation, filtered by the caller's effective permissions. */
export function Sidebar() {
  return (
    <aside className="hidden w-60 shrink-0 border-r border-ink-200/70 bg-white/70 backdrop-blur lg:block dark:border-ink-700/60 dark:bg-ink-900/60">
      <div className="flex h-16 items-center gap-2 border-b border-ink-200/70 px-5 dark:border-ink-700/60">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
          <Droplets className="h-4 w-4" aria-hidden />
        </span>
        <div>
          <p className="text-sm font-semibold leading-none">RO-Wise</p>
          <p className="mt-1 text-[10px] uppercase tracking-wider text-ink-500 dark:text-ink-400">
            Operations
          </p>
        </div>
      </div>

      <nav className="space-y-1 p-3" aria-label="Main">
        {NAV_ITEMS.map((item) => (
          <NavItemLink key={item.to} item={item} />
        ))}
      </nav>
    </aside>
  );
}

function NavItemLink({ item }: { item: (typeof NAV_ITEMS)[number] }) {
  const allowed = useHasPermission(item.permission ?? []);
  if (item.permission && !allowed) return null;

  const Icon = item.icon;

  if (item.pending) {
    return (
      <span
        aria-disabled="true"
        className="flex cursor-not-allowed items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink-400 dark:text-ink-500"
      >
        <Icon className="h-4 w-4" aria-hidden />
        <span className="flex-1">{item.label}</span>
        <span className="rounded bg-ink-200/70 px-1.5 py-0.5 text-[10px] font-medium text-ink-500 dark:bg-ink-700/60 dark:text-ink-400">
          soon
        </span>
      </span>
    );
  }

  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition',
          isActive
            ? 'bg-brand-600/10 font-medium text-brand-700 dark:text-brand-300'
            : 'text-ink-600 hover:bg-ink-200/50 dark:text-ink-300 dark:hover:bg-ink-700/50'
        )
      }
    >
      <Icon className="h-4 w-4" aria-hidden />
      {item.label}
    </NavLink>
  );
}
