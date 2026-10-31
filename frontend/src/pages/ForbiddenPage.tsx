import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

export function ForbiddenPage() {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
      <ShieldAlert className="h-8 w-8 text-danger" aria-hidden />
      <p className="font-mono text-xs text-ink-500">403</p>
      <h1 className="text-lg font-semibold">You do not have access to this page</h1>
      <p className="max-w-sm text-sm text-ink-500 dark:text-ink-400">
        Your account is signed in, but this action requires a permission your role does not
        include. Contact the plant manager if you believe this is a mistake.
      </p>
      <Link
        to="/"
        className="mt-2 rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700"
      >
        Back to dashboard
      </Link>
    </div>
  );
}
