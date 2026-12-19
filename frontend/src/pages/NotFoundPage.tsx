import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 text-center">
      <span className="mb-2 flex h-14 w-14 items-center justify-center rounded-lg bg-brand-50 text-brand-500 ring-1 ring-brand-100">
        <span className="font-mono text-lg font-semibold">404</span>
      </span>
      <h1 className="text-lg font-semibold text-ink-900">Page not found</h1>
      <p className="text-sm text-ink-500">The page you requested does not exist.</p>
      <Link to="/" className="mt-2 text-xs font-medium text-brand-700 hover:underline">
        Return to dashboard
      </Link>
    </div>
  );
}
