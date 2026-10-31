import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

interface SpinnerProps {
  className?: string;
  label?: string;
}

export function Spinner({ className, label = 'Loading' }: SpinnerProps) {
  return (
    <span className="inline-flex items-center gap-2 text-ink-500 dark:text-ink-400">
      <Loader2 className={cn('h-4 w-4 animate-spin', className)} aria-hidden />
      <span className="text-xs">{label}</span>
    </span>
  );
}

/** Full-page variant used while the session is being restored. */
export function FullPageSpinner({ label = 'Restoring session…' }: { label?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner label={label} />
    </div>
  );
}
