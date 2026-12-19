import { Field } from './Field';
import { Input } from './Input';

interface NumberFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  hint?: string | undefined;
  error?: string | undefined;
  required?: boolean;
  placeholder?: string;
  step?: string;
}

/** Numeric input with a unit suffix — the shape every engineering form in the app uses. */
export function NumberField({
  id,
  label,
  value,
  onChange,
  unit,
  hint,
  error,
  required,
  placeholder,
  step = 'any',
}: NumberFieldProps) {
  return (
    <Field label={label} htmlFor={id} hint={hint} error={error} required={required}>
      <div className="relative">
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          step={step}
          value={value}
          placeholder={placeholder}
          invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={unit ? 'num pr-14' : 'num'}
        />
        {unit ? (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-ink-500">
            {unit}
          </span>
        ) : null}
      </div>
    </Field>
  );
}
