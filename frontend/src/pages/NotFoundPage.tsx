import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 text-center">
      <p className="font-mono text-xs text-ink-500">404</p>
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="text-sm text-ink-500 dark:text-ink-400">
        The page you requested does not exist.
      </p>
      <Link to="/" className="mt-2 text-xs font-medium text-brand-700 dark:text-brand-300">
        Return to dashboard
      </Link>
    </div>
  );
}
