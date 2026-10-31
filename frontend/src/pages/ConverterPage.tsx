import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Calculator } from 'lucide-react';
import type { ConvertResponse } from '@ro-wise/shared';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Spinner } from '@/components/ui/Spinner';
import { ApiError } from '@/lib/errors';
import { useConvertMutation, useListUnitCategoriesQuery } from '@/features/calculations/api';

/**
 * Unit converter.
 *
 * The conversion itself runs on the server from one shared registry, so the app, the
 * API and (later) the dosing engine cannot disagree about what a bar is. Anything
 * the calculator does will use the same table.
 */
export function ConverterPage() {
  const { data: categories, isLoading } = useListUnitCategoriesQuery();
  const [convert, { isLoading: converting }] = useConvertMutation();

  const [categoryKey, setCategoryKey] = useState('pressure');
  const [from, setFrom] = useState('bar');
  const [to, setTo] = useState('psi');
  const [value, setValue] = useState('1');
  const [result, setResult] = useState<ConvertResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const category = useMemo(
    () => categories?.find((entry) => entry.key === categoryKey),
    [categories, categoryKey]
  );

  // When the category changes, reset the units to that category's first two members.
  useEffect(() => {
    if (!category || category.units.length < 2) return;
    setFrom(category.units[0]!.unit);
    setTo(category.units[1]!.unit);
    setResult(null);
    setError(null);
  }, [category]);

  async function run(next?: { from?: string; to?: string; value?: string }) {
    setError(null);
    try {
      const response = await convert({
        from: next?.from ?? from,
        to: next?.to ?? to,
        value: Number(next?.value ?? value),
      }).unwrap();
      setResult(response);
    } catch (conversionError) {
      setResult(null);
      setError(ApiError.from(conversionError).message);
    }
  }

  function swap() {
    const nextFrom = to;
    const nextTo = from;
    setFrom(nextFrom);
    setTo(nextTo);
    void run({ from: nextFrom, to: nextTo });
  }

  if (isLoading || !categories) {
    return (
      <div className="space-y-4">
        <PageHeader title="Unit converter" />
        <Card>
          <Spinner label="Loading units…" />
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Unit converter"
        description="Convert between the units found on plant gauges, laboratory reports and supplier datasheets."
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Conversion"
            description="Pressure, flow, concentration, conductivity, temperature, volume and mass"
            action={<Calculator className="h-4 w-4 text-ink-400" aria-hidden />}
          />

          <div className="space-y-4">
            <Field label="Quantity" htmlFor="category">
              <Select
                id="category"
                value={categoryKey}
                onChange={(event) => setCategoryKey(event.target.value)}
              >
                {categories.map((entry) => (
                  <option key={entry.key} value={entry.key}>
                    {entry.label}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="From" htmlFor="from">
                <Select id="from" value={from} onChange={(event) => setFrom(event.target.value)}>
                  {category?.units.map((unit) => (
                    <option key={unit.unit} value={unit.unit}>
                      {unit.unit} — {unit.label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="To" htmlFor="to">
                <Select id="to" value={to} onChange={(event) => setTo(event.target.value)}>
                  {category?.units.map((unit) => (
                    <option key={unit.unit} value={unit.unit}>
                      {unit.unit} — {unit.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field label="Value" htmlFor="value">
              <Input
                id="value"
                type="number"
                step="any"
                value={value}
                onChange={(event) => setValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void run();
                }}
              />
            </Field>

            <div className="flex gap-2">
              <Button onClick={() => void run()} loading={converting}>
                Convert
              </Button>
              <Button variant="secondary" onClick={swap} disabled={from === to}>
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
                Swap
              </Button>
            </div>

            {error ? (
              <Alert tone="danger" title="Cannot convert">
                {error}
              </Alert>
            ) : null}
          </div>
        </Card>

        <Card>
          <CardHeader title="Result" description="Base unit: accuracy is carried through the factor" />

          {result ? (
            <div className="space-y-3">
              <p className="font-mono text-3xl font-semibold text-brand-700 dark:text-brand-300">
                {result.result.toLocaleString(undefined, { maximumFractionDigits: 6 })}
                <span className="ml-2 text-base font-normal text-ink-500 dark:text-ink-400">
                  {result.to}
                </span>
              </p>
              <p className="text-xs text-ink-500 dark:text-ink-400">
                {result.value.toLocaleString(undefined, { maximumFractionDigits: 6 })} {result.from} ={' '}
                {result.result.toLocaleString(undefined, { maximumFractionDigits: 6 })} {result.to}
              </p>
              <p className="text-[11px] text-ink-500 dark:text-ink-400">
                Quantity: {categories.find((entry) => entry.key === result.category)?.label}
              </p>
            </div>
          ) : (
            <p className="py-8 text-center text-xs text-ink-500 dark:text-ink-400">
              Enter a value and press Convert.
            </p>
          )}

          <div className="mt-5 rounded-lg bg-ink-100 p-3 text-[11px] leading-relaxed text-ink-600 dark:bg-ink-800 dark:text-ink-300">
            <p className="font-medium">Why this matters</p>
            <p className="mt-1">
              Gauge readings arrive in bar or psi, laboratory results in mg/L or ppm, and vendor
              curves in m³/h or gpm. Converting by hand is where unit mistakes enter an operation —
              and a 10× error in a dosing calculation is a safety issue, not a rounding error.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
