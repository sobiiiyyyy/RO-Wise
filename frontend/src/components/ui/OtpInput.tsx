import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';

interface OtpInputProps {
  length: number;
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  invalid?: boolean;
  disabled?: boolean;
  label: string;
}

/**
 * One-time-code input: one box per digit, auto-advance, backspace steps back, and a
 * pasted code fills every box. `autocomplete="one-time-code"` lets phones offer the
 * code from the e-mail/SMS notification.
 */
export function OtpInput({ length, value, onChange, onComplete, invalid = false, disabled = false, label }: OtpInputProps) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');

  function setAt(index: number, digit: string) {
    const next = digits.slice();
    next[index] = digit;
    const joined = next.join('').slice(0, length);
    onChange(joined);
    if (joined.length === length && /^\d+$/.test(joined)) onComplete?.(joined);
  }

  function onKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      event.preventDefault();
      setAt(index - 1, '');
      refs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowLeft' && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < length - 1) {
      refs.current[index + 1]?.focus();
    }
  }

  function onPaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    event.preventDefault();
    fill(pasted);
  }

  function fill(code: string) {
    onChange(code);
    refs.current[Math.min(code.length, length - 1)]?.focus();
    if (code.length === length) onComplete?.(code);
  }

  return (
    <div role="group" aria-label={label} className="flex justify-between gap-2">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            refs.current[index] = el;
          }}
          aria-label={`${label} digit ${index + 1}`}
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          disabled={disabled}
          value={digit}
          autoFocus={index === 0}
          onPaste={onPaste}
          onKeyDown={(event) => onKeyDown(index, event)}
          onChange={(event) => {
            const typed = event.target.value.replace(/\D/g, '');
            // Phone autofill drops the whole code into one box.
            if (typed.length > 2) {
              fill(typed.slice(0, length));
              return;
            }
            const char = typed.slice(-1);
            setAt(index, char);
            if (char && index < length - 1) refs.current[index + 1]?.focus();
          }}
          className={cn(
            'num h-14 w-full min-w-0 rounded-lg border bg-white text-center text-2xl font-semibold text-ink-900 shadow-soft transition',
            'focus:outline-none focus:ring-[3px]',
            invalid
              ? 'border-danger focus:border-danger focus:ring-danger/15'
              : digit
                ? 'border-brand-500 focus:border-brand-500 focus:ring-brand-500/15'
                : 'border-ink-200 focus:border-brand-500 focus:ring-brand-500/15',
            'disabled:bg-ink-100'
          )}
        />
      ))}
    </div>
  );
}
