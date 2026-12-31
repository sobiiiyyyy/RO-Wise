import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useHasPermission } from '@/features/auth/hooks';
import { NAV_ITEMS, type NavItem } from '@/app/navigation';
import { cn } from '@/lib/cn';

/**
 * Primary navigation as a row of pills in the top bar. The active page is a raised
 * dark pill; the rest are plain text that lift on hover. Items the user lacks the
 * permission for are not rendered (the API enforces the same rule).
 */
export function PrimaryNav({ className }: { className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  // On a phone the row scrolls sideways: bring the current page's pill into view.
  useEffect(() => {
    const nav = ref.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft += active.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - active.offsetWidth) / 2;
  }, [pathname]);

  return (
    <nav ref={ref} aria-label="Main" className={className}>
      <ul className="flex items-center gap-1">
        {NAV_ITEMS.map((item) => (
          <NavPill key={item.to} item={item} />
        ))}
      </ul>
    </nav>
  );
}

const PILL =
  'inline-flex items-center whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-medium transition-all duration-200 xl:px-4 xl:text-[14px] ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-50';

function NavPill({ item }: { item: NavItem }) {
  const allowed = useHasPermission(item.permission ?? []);
  if (item.permission && !allowed) return null;
  const label = item.shortLabel ?? item.label;

  if (item.pending) {
    return (
      <li>
        <span aria-disabled="true" title={`${item.label} — coming soon`} className={cn(PILL, 'cursor-not-allowed text-ink-400')}>
          {label}
        </span>
      </li>
    );
  }

  return (
    <li>
      <NavLink
        to={item.to}
        end={item.to === '/'}
        title={item.label}
        className={({ isActive }) =>
          cn(
            PILL,
            isActive
              ? 'bg-gradient-to-b from-ink-700 to-ink-950 text-white ring-1 ring-ink-950 shadow-[0_8px_16px_-6px_rgb(2_11_16/0.55),inset_0_1px_0_rgb(255_255_255/0.16)]'
              : 'text-ink-700 hover:bg-white hover:text-ink-900 hover:shadow-soft active:scale-[0.97]'
          )
        }
      >
        {label}
      </NavLink>
    </li>
  );
}
