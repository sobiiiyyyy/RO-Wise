import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Calculator } from 'lucide-react';
import { unitLabel, type ConvertResponse } from '@ro-wise/shared';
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
 * Sensible starting pair per quantity — the conversions plant staff actually perform.
 */
const DEFAULT_PAIRS: Record<string, [string, string]> = {
  pressure: ['bar', 'psi'],
  flow: ['m3/h', 'gpm'],
  concentration: ['mg/L', 'ppm'],
  conductivity: ['uS/cm', 'mS/cm'],
  temperature: ['degC', 'degF'],
  volume: ['m3', 'L'],
  mass: ['kg', 'lb'],
};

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

  // When the category changes, pick that quantity's common pair (bar→psi, m³/h→gpm …)
  // and fall back to the first two members if the pair is unavailable. Defaulting to
  // the first two registry entries opened the converter on "pascal → kilopascal",
  // which nobody reaches for.
  useEffect(() => {
    if (!category || category.units.length < 2) return;

    const available = new Set(category.units.map((unit) => unit.unit));
    const preferred = DEFAULT_PAIRS[category.key];
    const [nextFrom, nextTo] =
      preferred && available.has(preferred[0]) && available.has(preferred[1])
        ? preferred
        : [category.units[0]!.unit, category.units[1]!.unit];

    setFrom(nextFrom);
    setTo(nextTo);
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
    <div className="space-y-6">
      <PageHeader
        title="Unit converter"
        description="Convert between the units found on plant gauges, laboratory reports and supplier datasheets."
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Conversion"
            description="Pressure, flow, concentration, conductivity, temperature, volume and mass"
            icon={<Calculator className="h-4 w-4" aria-hidden />}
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
                      {unit.unit === unit.label ? unit.unit : `${unitLabel(unit.unit)} (${unit.label})`}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="To" htmlFor="to">
                <Select id="to" value={to} onChange={(event) => setTo(event.target.value)}>
                  {category?.units.map((unit) => (
                    <option key={unit.unit} value={unit.unit}>
                      {unit.unit === unit.label ? unit.unit : `${unitLabel(unit.unit)} (${unit.label})`}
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

            <div className="flex flex-wrap gap-2 border-t border-ink-100 pt-4">
              <Button onClick={() => void run()} loading={converting}>
                Convert
              </Button>
              <Button variant="secondary" onClick={swap} disabled={from === to}>
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
                Swap units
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
          <CardHeader title="Result" />

          {result ? (
            <div className="space-y-3">
              <div className="rounded-lg bg-ink-900 px-5 py-5 text-white">
                <p className="num text-[34px] font-semibold leading-none tracking-tight">
                  {result.result.toLocaleString(undefined, { maximumFractionDigits: 6 })}
                  <span className="ml-2 text-base font-medium text-ink-400">{unitLabel(result.to)}</span>
                </p>
                <p className="mt-2 text-xs text-ink-400">
                  {result.value.toLocaleString(undefined, { maximumFractionDigits: 6 })}{' '}
                  {unitLabel(result.from)} ={' '}
                  {result.result.toLocaleString(undefined, { maximumFractionDigits: 6 })}{' '}
                  {unitLabel(result.to)}
                </p>
              </div>
              <p className="text-[11px] text-ink-500">
                Quantity: {categories.find((entry) => entry.key === result.category)?.label}
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-ink-300 px-4 py-10 text-center">
              <Calculator className="h-5 w-5 text-ink-400" aria-hidden />
              <p className="mt-2 text-xs text-ink-500">Enter a value and press Convert.</p>
            </div>
          )}

          <div className="mt-5 rounded-lg border border-ink-200 bg-ink-50 p-3.5 text-xs leading-relaxed text-ink-600">
            <p className="font-semibold text-ink-800">Why this matters</p>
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
