import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Calculator, FlaskRound, Gauge, RotateCcw } from 'lucide-react';
import {
  DOSE_BASIS_LABELS,
  DOSE_BASES,
  type DoseBasis,
  type RoPerformanceResult,
} from '@ro-wise/shared';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardHeader } from '@/components/ui/Card';
import { Tabs } from '@/components/ui/Tabs';
import { NumberField } from '@/components/ui/NumberField';
import { Field } from '@/components/ui/Field';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { useHasPermission } from '@/features/auth/hooks';
import { useListPlantsQuery } from '@/features/plants/api';
import { useListChemicalsQuery } from '@/features/chemicals/api';
import { useDosingMutation, useRoPerformanceMutation, type DosingResponseDto } from '@/features/calculations/api';
import { ApiError, fieldErrorsFrom } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/cn';
import { RoFlowDiagram } from '@/components/charts/RoFlowDiagram';

type Tab = 'performance' | 'dosing';

/** Blank input → undefined; anything else → number (the API validates the rest). */
const num = (value: string): number | undefined => (value.trim() === '' ? undefined : Number(value));

/**
 * RO performance and chemical dosing calculators.
 *
 * Both run on the API — the system of record for a calculation — using the same pure
 * functions the shared package exports. Formulas and sources: docs/CALC_SPEC.md §7.
 */
export function CalculatorsPage() {
  const [tab, setTab] = useState<Tab>('performance');

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Calculation engine"
        title="RO performance & dosing"
        description="Validated engineering calculations for decision support. Results inform qualified staff — they never drive equipment."
      />

      <Tabs<Tab>
        label="Calculator"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'performance', label: 'RO performance' },
          { value: 'dosing', label: 'Chemical dosing' },
        ]}
      />

      {tab === 'performance' ? <PerformanceCalculator /> : <DosingCalculator />}
    </div>
  );
}

/* ═════════════════════════════ RO performance ═════════════════════════════ */

const PERFORMANCE_DEFAULTS = {
  feedFlowM3h: '60',
  permeateFlowM3h: '42',
  feedTdsMgL: '1250',
  permeateTdsMgL: '28',
  feedPressureBar: '14.5',
  concentratePressureBar: '12.8',
  permeatePressureBar: '0.6',
  membraneElements: '',
  areaPerElementM2: '37',
};

function PerformanceCalculator() {
  const [form, setForm] = useState(PERFORMANCE_DEFAULTS);
  const [result, setResult] = useState<RoPerformanceResult | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [calculate, { isLoading }] = useRoPerformanceMutation();
  const { data: plantsData } = useListPlantsQuery({ pageSize: 50 });

  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  // Show a worked example on first open, so the page never starts as a blank panel.
  const ranOnce = useRef(false);
  useEffect(() => {
    if (ranOnce.current) return;
    ranOnce.current = true;
    void run();
  }, []);

  function prefillFromPlant(plantId: string) {
    const plant = plantsData?.items.find((entry) => entry.id === plantId);
    if (!plant) return;
    setForm((current) => ({
      ...current,
      feedFlowM3h:
        plant.designCapacityM3h && plant.designRecoveryPct
          ? String(Math.round((plant.designCapacityM3h / (plant.designRecoveryPct / 100)) * 10) / 10)
          : current.feedFlowM3h,
      permeateFlowM3h: plant.designCapacityM3h ? String(plant.designCapacityM3h) : current.permeateFlowM3h,
      feedPressureBar: plant.designPressureBar ? String(plant.designPressureBar) : current.feedPressureBar,
      membraneElements:
        plant.vesselsTotal && plant.membranesPerVessel
          ? String(plant.vesselsTotal * plant.membranesPerVessel)
          : current.membraneElements,
    }));
  }

  async function run() {
    setErrors({});
    setFormError(null);
    try {
      const response = await calculate({
        feedFlowM3h: Number(form.feedFlowM3h),
        permeateFlowM3h: Number(form.permeateFlowM3h),
        feedTdsMgL: num(form.feedTdsMgL),
        permeateTdsMgL: num(form.permeateTdsMgL),
        feedPressureBar: num(form.feedPressureBar),
        concentratePressureBar: num(form.concentratePressureBar),
        permeatePressureBar: num(form.permeatePressureBar),
        membraneElements: num(form.membraneElements),
        areaPerElementM2: num(form.areaPerElementM2),
      }).unwrap();
      setResult(response);
    } catch (error) {
      setResult(null);
      setErrors(fieldErrorsFrom(error));
      setFormError(ApiError.from(error).message);
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,420px)_1fr]">
      <Card>
        <CardHeader
          title="Operating data"
          description="Enter what the plant log shows. Optional fields unlock more outputs."
          icon={<Gauge className="h-4 w-4" aria-hidden />}
        />

        {plantsData && plantsData.items.length > 0 ? (
          <Field label="Prefill from plant design" htmlFor="perf-plant" className="mb-4">
            <Select id="perf-plant" defaultValue="" onChange={(event) => prefillFromPlant(event.target.value)}>
              <option value="">Choose a plant…</option>
              {plantsData.items.map((plant) => (
                <option key={plant.id} value={plant.id}>
                  {plant.name} · {plant.code}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <FormSection title="Flow">
          <NumberField id="feedFlowM3h" label="Feed flow" unit="m³/h" required value={form.feedFlowM3h} onChange={set('feedFlowM3h')} error={errors.feedFlowM3h} />
          <NumberField id="permeateFlowM3h" label="Permeate flow" unit="m³/h" required value={form.permeateFlowM3h} onChange={set('permeateFlowM3h')} error={errors.permeateFlowM3h} />
        </FormSection>
        <FormSection title="Quality (TDS)">
          <NumberField id="feedTdsMgL" label="Feed TDS" unit="mg/L" value={form.feedTdsMgL} onChange={set('feedTdsMgL')} error={errors.feedTdsMgL} />
          <NumberField id="permeateTdsMgL" label="Permeate TDS" unit="mg/L" value={form.permeateTdsMgL} onChange={set('permeateTdsMgL')} error={errors.permeateTdsMgL} />
        </FormSection>
        <FormSection title="Pressure" columns={3}>
          <NumberField id="feedPressureBar" label="Feed" unit="bar" value={form.feedPressureBar} onChange={set('feedPressureBar')} error={errors.feedPressureBar} />
          <NumberField id="concentratePressureBar" label="Concentrate" unit="bar" value={form.concentratePressureBar} onChange={set('concentratePressureBar')} error={errors.concentratePressureBar} />
          <NumberField id="permeatePressureBar" label="Permeate" unit="bar" value={form.permeatePressureBar} onChange={set('permeatePressureBar')} error={errors.permeatePressureBar} />
        </FormSection>
        <FormSection title="Membranes">
          <NumberField id="membraneElements" label="Elements installed" value={form.membraneElements} onChange={set('membraneElements')} error={errors.membraneElements} step="1" />
          <NumberField id="areaPerElementM2" label="Area per element" unit="m²" hint="8″ element ≈ 37 m²" value={form.areaPerElementM2} onChange={set('areaPerElementM2')} error={errors.areaPerElementM2} />
        </FormSection>

        <div className="mt-5 flex gap-2 border-t border-ink-100 pt-4">
          <Button onClick={() => void run()} loading={isLoading}>
            <Calculator className="h-4 w-4" aria-hidden />
            Calculate
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setForm(PERFORMANCE_DEFAULTS);
              setResult(null);
              setErrors({});
              setFormError(null);
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Reset
          </Button>
        </div>
        {formError ? (
          <Alert tone="danger" title="Cannot calculate" className="mt-4">
            {formError}
          </Alert>
        ) : null}
      </Card>

      <div className="space-y-4">
        {result ? (
          <>
            <Card>
              <CardHeader title="Mass balance" description="Stream widths are proportional to flow" />
              <RoFlowDiagram
                feedFlow={Number(form.feedFlowM3h)}
                feedTds={num(form.feedTdsMgL)}
                permeateTds={num(form.permeateTdsMgL)}
                result={result}
              />
            </Card>
            <div className="stagger grid grid-cols-2 gap-3 lg:grid-cols-3">
              <ResultTile label="Recovery" value={result.recoveryPct} unit="%" formula="Qp ÷ Qf" emphasis />
              <ResultTile label="Salt rejection" value={result.saltRejectionPct} unit="%" formula="1 − Cp ÷ Cf" emphasis />
              <ResultTile label="Differential pressure" value={result.differentialPressureBar} unit="bar" formula="Pfeed − Pconc" emphasis />
              <ResultTile label="Concentrate flow" value={result.concentrateFlowM3h} unit="m³/h" formula="Qf − Qp" />
              <ResultTile label="Concentration factor" value={result.concentrationFactor} unit="×" formula="1 ÷ (1 − R)" />
              <ResultTile label="Salt passage" value={result.saltPassagePct} unit="%" formula="Cp ÷ Cf" />
              <ResultTile label="Concentrate TDS" value={result.concentrateTdsMgL} unit="mg/L" formula="(Qf·Cf − Qp·Cp) ÷ Qc" decimals={0} />
              <ResultTile label="Trans-membrane pressure" value={result.transmembranePressureBar} unit="bar" formula="(Pf + Pc)/2 − Pp" />
              <ResultTile label="Average flux" value={result.averageFluxLmh} unit="LMH" formula="Qp ÷ membrane area" />
            </div>
            <Alert tone="info" title="Reading the numbers">
              Compare recovery with the plant&apos;s design value and trend rejection and ΔP over time. A falling
              rejection or a ΔP rising more than ~15 % above baseline are the usual triggers to investigate fouling or
              plan a CIP — confirm against the membrane manufacturer&apos;s guidance.
            </Alert>
          </>
        ) : (
          <ResultPlaceholder text="Enter operating data and press Calculate to see recovery, rejection, ΔP and flux." />
        )}
      </div>
    </div>
  );
}

/* ═════════════════════════════ dosing ═════════════════════════════ */

const DOSING_DEFAULTS = {
  chemicalId: '',
  flowM3h: '60',
  doseMgL: '3',
  doseBasis: 'product' as DoseBasis,
  productStrengthPct: '',
  densityKgL: '',
  solutionStrengthPct: '100',
  operatingHoursPerDay: '24',
  stockKg: '',
  pricePerKg: '',
};

function DosingCalculator() {
  const [form, setForm] = useState(DOSING_DEFAULTS);
  const [response, setResponse] = useState<DosingResponseDto | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [calculate, { isLoading }] = useDosingMutation();
  const canReadChemicals = useHasPermission('chemical:read');
  const { data: chemicals } = useListChemicalsQuery({ pageSize: 100 }, { skip: !canReadChemicals });

  const chemical = useMemo(
    () => chemicals?.items.find((entry) => entry.id === form.chemicalId),
    [chemicals, form.chemicalId]
  );

  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  async function run() {
    setErrors({});
    setFormError(null);
    try {
      const result = await calculate({
        chemicalId: form.chemicalId || undefined,
        flowM3h: Number(form.flowM3h),
        doseMgL: Number(form.doseMgL),
        doseBasis: form.doseBasis,
        productStrengthPct: num(form.productStrengthPct),
        densityKgL: num(form.densityKgL),
        solutionStrengthPct: num(form.solutionStrengthPct) ?? 100,
        operatingHoursPerDay: num(form.operatingHoursPerDay) ?? 24,
        stockKg: num(form.stockKg),
        pricePerKg: num(form.pricePerKg),
      }).unwrap();
      setResponse(result);
    } catch (error) {
      setResponse(null);
      setErrors(fieldErrorsFrom(error));
      setFormError(ApiError.from(error).message);
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,420px)_1fr]">
      <Card>
        <CardHeader
          title="Dosing inputs"
          description="The dose is your engineering decision; the engine converts it to pump and stock quantities."
          icon={<FlaskRound className="h-4 w-4" aria-hidden />}
        />

        <Field label="Chemical" htmlFor="chemicalId" hint={chemical ? undefined : 'Or enter strength and density below'}>
          <Select id="chemicalId" value={form.chemicalId} onChange={(event) => set('chemicalId')(event.target.value)}>
            <option value="">Custom product</option>
            {chemicals?.items.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name} ({entry.code})
              </option>
            ))}
          </Select>
        </Field>
        {chemical ? (
          <p className="num mt-2 rounded-md bg-ink-50 px-3 py-2 text-xs text-ink-600 ring-1 ring-ink-200">
            {formatNumber(chemical.productStrengthPct)} % w/w · {formatNumber(chemical.densityKgL, 3)} kg/L
            {chemical.doseMinMgL !== null || chemical.doseMaxMgL !== null
              ? ` · supplier range ${chemical.doseMinMgL ?? '?'}–${chemical.doseMaxMgL ?? '?'} mg/L`
              : ''}
          </p>
        ) : null}

        <FormSection title="Dose">
          <NumberField id="flowM3h" label="Dosed flow" unit="m³/h" required value={form.flowM3h} onChange={set('flowM3h')} error={errors.flowM3h} />
          <NumberField id="doseMgL" label="Target dose" unit="mg/L" required value={form.doseMgL} onChange={set('doseMgL')} error={errors.doseMgL} />
        </FormSection>
        <Field label="Dose basis" htmlFor="doseBasis" className="mt-3">
          <Select id="doseBasis" value={form.doseBasis} onChange={(event) => set('doseBasis')(event.target.value)}>
            {DOSE_BASES.map((basis) => (
              <option key={basis} value={basis}>
                {DOSE_BASIS_LABELS[basis]}
              </option>
            ))}
          </Select>
        </Field>

        <FormSection title="Product">
          <NumberField
            id="productStrengthPct"
            label="Strength"
            unit="% w/w"
            value={form.productStrengthPct}
            placeholder={chemical ? String(chemical.productStrengthPct) : undefined}
            onChange={set('productStrengthPct')}
            error={errors.productStrengthPct}
          />
          <NumberField
            id="densityKgL"
            label="Density"
            unit="kg/L"
            value={form.densityKgL}
            placeholder={chemical ? String(chemical.densityKgL) : undefined}
            onChange={set('densityKgL')}
            error={errors.densityKgL}
          />
          <NumberField id="solutionStrengthPct" label="Day-tank solution" unit="%" hint="100 = dosed neat" value={form.solutionStrengthPct} onChange={set('solutionStrengthPct')} error={errors.solutionStrengthPct} />
          <NumberField id="operatingHoursPerDay" label="Operating hours" unit="h/day" value={form.operatingHoursPerDay} onChange={set('operatingHoursPerDay')} error={errors.operatingHoursPerDay} />
        </FormSection>
        <FormSection title="Stock & cost (optional)">
          <NumberField id="stockKg" label="Stock on hand" unit="kg" value={form.stockKg} onChange={set('stockKg')} error={errors.stockKg} />
          <NumberField id="pricePerKg" label="Price" unit="per kg" value={form.pricePerKg} onChange={set('pricePerKg')} error={errors.pricePerKg} />
        </FormSection>

        <div className="mt-5 flex gap-2 border-t border-ink-100 pt-4">
          <Button onClick={() => void run()} loading={isLoading}>
            <Calculator className="h-4 w-4" aria-hidden />
            Calculate dosing
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setForm(DOSING_DEFAULTS);
              setResponse(null);
              setErrors({});
              setFormError(null);
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Reset
          </Button>
        </div>
        {formError ? (
          <Alert tone="danger" title="Cannot calculate" className="mt-4">
            {formError}
          </Alert>
        ) : null}
      </Card>

      <div className="space-y-4">
        {response ? (
          <>
            {response.warnings.map((warning) => (
              <Alert key={warning} tone="warning" title="Check the dose">
                {warning}
              </Alert>
            ))}

            <Card className="border-ink-900! bg-ink-900! text-white">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-400">Dosing pump setpoint</p>
              <div className="mt-3 flex flex-wrap items-end gap-x-10 gap-y-3">
                <p className="num text-[40px] font-semibold leading-none tracking-tight">
                  {formatNumber(response.result.pumpLitresPerHour, 3)}
                  <span className="ml-1.5 text-base font-medium text-ink-400">L/h</span>
                </p>
                <p className="num text-2xl font-semibold leading-none text-ink-200">
                  {formatNumber(response.result.pumpMillilitresPerMinute, 1)}
                  <span className="ml-1.5 text-sm font-medium text-ink-400">mL/min</span>
                </p>
              </div>
              <p className="mt-3 text-xs text-ink-400">
                {response.chemical ? `${response.chemical.name} · ` : ''}
                {formatNumber(response.input.doseMgL)} mg/L {response.input.doseBasis === 'active' ? 'active' : 'product'} into{' '}
                {formatNumber(response.input.flowM3h)} m³/h
                {response.input.solutionStrengthPct < 100 ? ` · ${response.input.solutionStrengthPct}% day-tank solution` : ''}
              </p>
            </Card>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              <ResultTile label="Product dose" value={response.result.productDoseMgL} unit="mg/L" formula="as supplied" />
              <ResultTile label="Active delivered" value={response.result.activeGramsPerHour} unit="g/h" formula="dose × Q" />
              <ResultTile label="Neat product" value={response.result.productLitresPerHour} unit="L/h" formula="kg/h ÷ density" decimals={4} />
              <ResultTile label="Consumption" value={response.result.productKgPerDay} unit="kg/day" formula="kg/h × hours" emphasis />
              <ResultTile label="Consumption" value={response.result.productLitresPerDay} unit="L/day" formula="L/h × hours" />
              <ResultTile label="Days of stock" value={response.result.daysOfStock} unit="days" formula="stock ÷ kg/day" emphasis />
              <ResultTile label="Chemical cost" value={response.result.costPerDay} unit="per day" formula="kg/day × price" />
            </div>
          </>
        ) : (
          <ResultPlaceholder text="Choose a chemical (or enter its strength and density), set the dose and press Calculate dosing." />
        )}
      </div>
    </div>
  );
}

/* ═════════════════════════════ shared bits ═════════════════════════════ */

function FormSection({ title, children, columns = 2 }: { title: string; children: ReactNode; columns?: 2 | 3 }) {
  return (
    <fieldset className="mt-4">
      <legend className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-500">{title}</legend>
      <div className={cn('grid gap-3', columns === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2')}>{children}</div>
    </fieldset>
  );
}

function ResultTile({
  label,
  value,
  unit,
  formula,
  emphasis = false,
  decimals = 2,
}: {
  label: string;
  value: number | null;
  unit: string;
  formula: string;
  emphasis?: boolean;
  decimals?: number;
}) {
  return (
    <div
      className={cn(
        'rounded-[var(--radius-card)] border bg-white p-4 shadow-soft',
        emphasis ? 'border-brand-200' : 'border-ink-200/80'
      )}
    >
      <p className="text-xs font-medium text-ink-500">{label}</p>
      <p className="num mt-2 text-2xl font-semibold leading-none tracking-tight text-ink-900">
        {value === null ? <span className="text-ink-300">—</span> : formatNumber(value, decimals)}
        {value !== null ? <span className="ml-1 text-xs font-medium text-ink-500">{unit}</span> : null}
      </p>
      <p className="mt-2 font-mono text-[10px] text-ink-500">{value === null ? 'needs more inputs' : formula}</p>
    </div>
  );
}

function ResultPlaceholder({ text }: { text: string }) {
  return (
    <div className="flex h-full min-h-64 flex-col items-center justify-center rounded-[var(--radius-card)] border border-dashed border-ink-300 bg-white px-6 py-12 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
        <Calculator className="h-5 w-5" aria-hidden />
      </span>
      <p className="mt-3 max-w-sm text-sm text-ink-500">{text}</p>
    </div>
  );
}
