import { cn } from '@/lib/cn';

export interface TabOption<T extends string> {
  value: T;
  label: string;
}

interface TabsProps<T extends string> {
  value: T;
  options: TabOption<T>[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}

/** Underline tabs for switching between sections of one page. */
export function Tabs<T extends string>({ value, options, onChange, label, className }: TabsProps<T>) {
  return (
    <div role="tablist" aria-label={label} className={cn('flex gap-1 border-b border-ink-200', className)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              '-mb-px border-b-2 px-3 pb-2.5 pt-1 text-sm font-medium transition-colors',
              selected
                ? 'border-brand-600 text-ink-900'
                : 'border-transparent text-ink-500 hover:border-ink-300 hover:text-ink-800'
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
