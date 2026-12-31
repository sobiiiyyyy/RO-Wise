import type { StockItem } from '@ro-wise/shared';
import { cn } from '@/lib/cn';

/** Balance as a bar with the reorder level marked. Full is 3× that level, or the balance when none is set. */
export function StockLevel({ item }: { item: StockItem }) {
  const scale = Math.max(item.reorderLevel * 3, item.balance, 1);
  const marker = item.reorderLevel > 0 ? Math.min(100, (item.reorderLevel / scale) * 100) : null;

  return (
    <div className="relative h-2 rounded-full bg-ink-100" aria-hidden>
      <div
        className={cn('h-full rounded-full', item.belowReorder ? 'bg-warning' : 'bg-brand-500')}
        style={{ width: `${Math.min(100, (item.balance / scale) * 100)}%` }}
      />
      {marker !== null ? (
        <span className="absolute -bottom-1 -top-1 w-0.5 rounded bg-ink-700" style={{ left: `${marker}%` }} />
      ) : null}
    </div>
  );
}
