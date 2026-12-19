import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { PaginationMeta } from '@ro-wise/shared';

interface PaginationProps {
  meta: PaginationMeta;
  onPage: (page: number) => void;
  noun?: string;
}

/** Table footer: range shown, total, previous/next. */
export function Pagination({ meta, onPage, noun = 'records' }: PaginationProps) {
  if (meta.total === 0) return null;
  const first = (meta.page - 1) * meta.pageSize + 1;
  const last = Math.min(meta.page * meta.pageSize, meta.total);

  return (
    <div className="flex items-center justify-between gap-3 border-t border-ink-200 px-4 py-2.5 text-xs text-ink-500">
      <span className="num">
        {first}–{last} of {meta.total} {noun}
      </span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Previous page"
          disabled={meta.page <= 1}
          onClick={() => onPage(meta.page - 1)}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-ink-200 bg-white text-ink-600 transition hover:bg-ink-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
        </button>
        <span className="num px-2">
          Page {meta.page} / {Math.max(1, meta.totalPages)}
        </span>
        <button
          type="button"
          aria-label="Next page"
          disabled={meta.page >= meta.totalPages}
          onClick={() => onPage(meta.page + 1)}
          className="flex h-7 w-7 items-center justify-center rounded-md border border-ink-200 bg-white text-ink-600 transition hover:bg-ink-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
