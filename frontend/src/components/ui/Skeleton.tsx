import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Card } from './Card';

/** Grey stand-ins the size of the real content, so a page does not jump when its data arrives. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-ink-200/70', className)} />;
}

function Loading({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Matches `.data-table`: rows of cells on a desktop, a stack of cards below 1024px. */
export function TableSkeleton({ label, columns, rows = 6 }: { label: string; columns: number; rows?: number }) {
  return (
    <Loading label={label}>
      <Card flush className="overflow-hidden">
        <div className="hidden h-10 border-b border-ink-200 bg-ink-50 lg:block" />
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="border-b border-ink-100 p-4 last:border-b-0 lg:flex lg:h-[61px] lg:items-center lg:gap-6 lg:py-0">
            <div className="space-y-1.5 lg:w-52">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-24" />
            </div>
            <div className="mt-4 grid flex-1 grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 lg:mt-0 lg:flex lg:justify-between">
              {Array.from({ length: columns - 1 }, (_, cell) => (
                <Skeleton key={cell} className="h-9 w-20 lg:h-4 lg:w-16" />
              ))}
            </div>
          </div>
        ))}
      </Card>
    </Loading>
  );
}

function Tiles({ count }: { count: number }) {
  return (
    <Card flush className="divide-y divide-ink-100 sm:flex sm:divide-x sm:divide-y-0">
      {Array.from({ length: count }, (_, tile) => (
        <div key={tile} className="flex h-[59px] flex-1 items-center justify-between px-4 sm:block sm:h-[102px] sm:space-y-4 sm:px-5 sm:py-5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-7 w-16" />
        </div>
      ))}
    </Card>
  );
}

/** Three figures above a table: staff accounts and plant stock. */
export function TilesSkeleton({ label }: { label: string }) {
  return (
    <Loading label={label}>
      <Tiles count={3} />
    </Loading>
  );
}

export function DashboardSkeleton() {
  return (
    <Loading label="Loading dashboard…" className="space-y-6">
      <Skeleton className="h-[300px] rounded-[var(--radius-card)] sm:h-[364px] lg:h-80" />
      <Tiles count={4} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="space-y-4 xl:col-span-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-72 w-full" />
        </Card>
        <Card className="space-y-4">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </Card>
      </div>
    </Loading>
  );
}
