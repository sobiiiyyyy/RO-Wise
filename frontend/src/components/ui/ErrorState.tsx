import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Could not load data',
  message = 'The API did not answer. Check that the server is running.',
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-danger/30 bg-danger/5 p-4">
      <div className="flex items-center gap-2 text-danger">
        <AlertTriangle className="h-4 w-4" aria-hidden />
        <span className="text-sm font-semibold">{title}</span>
      </div>
      <p className="text-xs text-ink-600 dark:text-ink-300">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-md bg-white px-2.5 py-1.5 text-xs font-medium text-ink-700 ring-1 ring-ink-300 transition hover:bg-ink-50 dark:bg-ink-800 dark:text-ink-200 dark:ring-ink-600"
        >
          <RefreshCw className="h-3 w-3" aria-hidden />
          Retry
        </button>
      ) : null}
    </div>
  );
}
