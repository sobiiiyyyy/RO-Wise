import { CheckCircle2, Circle } from 'lucide-react';
import { cn } from '@/lib/cn';

export const PASSWORD_RULES = [
  { label: 'At least 12 characters', test: (value: string) => value.length >= 12 },
  { label: 'A lowercase letter', test: (value: string) => /[a-z]/.test(value) },
  { label: 'An uppercase letter', test: (value: string) => /[A-Z]/.test(value) },
  { label: 'A digit', test: (value: string) => /[0-9]/.test(value) },
  { label: 'No 4× repeated characters', test: (value: string) => value.length > 0 && !/(.)\1{3,}/.test(value) },
];

/** Live checklist of the password policy. The server also rejects common and reused passwords. */
export function PasswordRules({ value }: { value: string }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5" aria-label="Password requirements">
      {PASSWORD_RULES.map((rule) => {
        const ok = rule.test(value);
        return (
          <li key={rule.label} className={cn('flex items-center gap-1.5 text-xs', ok ? 'text-success' : 'text-ink-500')}>
            {ok ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : <Circle className="h-3.5 w-3.5" aria-hidden />}
            {rule.label}
          </li>
        );
      })}
      <li className="col-span-2 text-[11px] text-ink-500">
        Common words, sequences like 12345, your name or e-mail, and your last 5 passwords are not accepted.
      </li>
    </ul>
  );
}
