import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, ArrowRight, Beaker, Droplets, FileText, Package } from 'lucide-react';
import {
  DASHBOARD_WINDOWS,
  SAMPLE_POINT_LABELS,
  SAMPLE_POINTS,
  type DashboardSummary,
  type DashboardWindow,
} from '@ro-wise/shared';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardHeader } from '@/components/ui/Card';
import { Select } from '@/components/ui/Select';
import { KpiTile } from '@/components/ui/Stat';
import { StatusPill } from '@/components/ui/StatusPill';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { useListPlantsQuery } from '@/features/plants/api';
import { useGetSummaryQuery } from '@/features/dashboard/api';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { cn } from '@/lib/cn';
import { TrendChart, type TrendSeriesDef } from '@/components/charts/TrendChart';
import { RadialGauge } from '@/components/charts/RadialGauge';
import { ProcessView } from '@/components/three/ProcessView';
import { palette, streams } from '@/lib/palette';

/** Series colours as literal hex — Recharts cannot read CSS custom properties. */
const ICON = 'h-4 w-4';

export function DashboardPage() {
  const [plantId, setPlantId] = useState('');
  const [days, setDays] = useState<DashboardWindow>(30);

  const { data: plantsData } = useListPlantsQuery({ pageSize: 50 });
  const { data, isLoading, isError, isFetching, refetch } = useGetSummaryQuery({
    plantId: plantId || undefined,
    days,
  });

  const plants = plantsData?.items ?? [];

  /** Pivot the trend series into the row-per-timestamp shape Recharts expects. */
  const chartData = useMemo(() => {
    if (!data) return [];
    const rows = new Map<string, Record<string, number | string>>();

    for (const series of data.trends) {
      const key = `${series.parameter.code} ${SAMPLE_POINT_LABELS[series.samplePoint]}`;
      for (const point of series.points) {
        const row = rows.get(point.sampledAt) ?? { sampledAt: point.sampledAt };
        row[key] = point.value;
        rows.set(point.sampledAt, row);
      }
    }

    return [...rows.values()].sort(
      (a, b) => new Date(String(a.sampledAt)).getTime() - new Date(String(b.sampledAt)).getTime()
    );
  }, [data]);

  const trendSeries = useMemo<TrendSeriesDef[]>(
    () =>
      (data?.trends ?? []).map((series, index) => ({
        key: `${series.parameter.code} ${SAMPLE_POINT_LABELS[series.samplePoint]}`,
        colour:
          series.samplePoint === 'raw_feed'
            ? streams.feed
            : series.samplePoint === 'concentrate'
              ? streams.concentrate
              : index > 1
                ? palette.accent[300]
                : streams.permeate,
        axis: series.samplePoint === 'raw_feed' ? 'left' : 'right',
        unit: series.parameter.unit,
        dashed: series.parameter.code !== 'TDS',
      })),
    [data]
  );

  const newest = data?.latestByPoint.map((entry) => entry.sampledAt).sort().at(-1);

  if (isError) {
    return (
      <div className="space-y-4">
        <PageHeader title="Dashboard" />
        <Alert tone="danger" title="Could not load the dashboard">
          <button type="button" onClick={() => void refetch()} className="underline">
            Retry
          </button>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={data?.plant ? `${data.plant.code} · Operations overview` : 'Operations overview'}
        title="Dashboard"
        description="What was recorded, what needs attention, and how water quality is moving."
        actions={
          <>
            <div className="w-full sm:w-72">
              <Select
                aria-label="Select plant"
                value={plantId || data?.plant?.id || ''}
                onChange={(event) => setPlantId(event.target.value)}
              >
                {plants.map((plant) => (
                  <option key={plant.id} value={plant.id}>
                    {plant.name} · {plant.code}
                  </option>
                ))}
              </Select>
            </div>
            <div className="segmented" role="group" aria-label="Select window">
              {DASHBOARD_WINDOWS.map((window) => (
                <button
                  key={window}
                  type="button"
                  aria-pressed={days === window}
                  onClick={() => setDays(window)}
                >
                  {window}d
                </button>
              ))}
            </div>
          </>
        }
      />

      {isLoading || !data ? (
        <Card>
          <Spinner label="Loading dashboard…" />
        </Card>
      ) : !data.plant ? (
        <EmptyState
          title="No plant in scope"
          description="An administrator must assign you to a plant before there is anything to show."
        />
      ) : (
        <div className={cn('space-y-6 transition-opacity', isFetching && 'opacity-70')}>
          {data.kpis.readingsInWindow === 0 && newest ? (
            <Alert tone="info" title={`No readings in the last ${data.windowDays} days`}>
              The newest is from {formatDate(newest)}.{' '}
              {data.windowDays < 90 ? (
                <button type="button" className="font-medium text-brand-700 underline" onClick={() => setDays(90)}>
                  Show the last 90 days
                </button>
              ) : null}
            </Alert>
          ) : null}
          <ProcessHero
            plantName={data.plant.name}
            performance={data.performance}
            designRecovery={data.plant.designRecoveryPct}
          />

          <section className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-label="Key figures">
            <KpiTile
              title={`Readings · last ${data.windowDays} days`}
              caption={data.plant.name}
              value={data.kpis.readingsInWindow}
              icon={<FileText className={ICON} aria-hidden />}
              footer={
                <span>
                  {data.kpis.drafts} draft · {data.kpis.voided} voided
                </span>
              }
            />
            <KpiTile
              title="Parameters covered"
              caption="Distinct measurements in the window"
              value={data.kpis.parametersRecorded}
              icon={<Beaker className={ICON} aria-hidden />}
              tone="neutral"
            />
            <KpiTile
              title="Out of range"
              caption="Outside plausibility bounds"
              value={data.kpis.outOfRange}
              tone={data.kpis.outOfRange === 0 ? 'success' : 'warning'}
              icon={<AlertTriangle className={ICON} aria-hidden />}
              footer={
                <StatusPill
                  label={data.kpis.outOfRange === 0 ? 'All plausible' : 'Review needed'}
                  tone={data.kpis.outOfRange === 0 ? 'success' : 'warning'}
                />
              }
            />
            <KpiTile
              title="Plants in scope"
              caption="Plants you are a member of"
              value={data.kpis.plantsInScope}
              icon={<Activity className={ICON} aria-hidden />}
              tone="neutral"
            />
          </section>

          <section className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader
                title="Water quality trend"
                description="Feed versus permeate — the gap between them is the rejection the membranes achieve."
              />
              {chartData.length === 0 ? (
                <EmptyState
                  title="No trend data in this window"
                  description="Record readings to build a trend, or widen the time window."
                />
              ) : (
                <>
                  <TrendChart data={chartData} series={trendSeries} />
                  <p className="mt-2 text-[11px] text-ink-500">
                    Left axis: feed concentration · right axis: permeate · click a chip to hide a series, drag the bar below the chart to zoom
                  </p>
                </>
              )}
            </Card>

            <div className="grid gap-4">
              <PerformanceCard performance={data.performance} designRecovery={data.plant.designRecoveryPct} />
              <StockCard inventory={data.inventory} />
            </div>
          </section>

          <section className="grid items-start gap-4 xl:grid-cols-5">
            <Card className="xl:col-span-3">
              <CardHeader title="Latest by sample point" description="Current condition, in process order" />
              {data.latestByPoint.length === 0 ? (
                <EmptyState title="No readings yet" />
              ) : (
                <div className="grid gap-3 md:grid-cols-3">
                  {[...data.latestByPoint]
                    .sort((a, b) => SAMPLE_POINTS.indexOf(a.samplePoint) - SAMPLE_POINTS.indexOf(b.samplePoint))
                    .map((latest) => (
                      <div key={latest.samplePoint} className="rounded-lg border border-ink-200 bg-ink-50/60">
                        <div className="flex items-center justify-between border-b border-ink-200 px-3 py-2">
                          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink-800">
                            <Droplets
                              className={cn(
                                'h-3.5 w-3.5',
                                latest.samplePoint === 'permeate' ? 'text-brand-500' : latest.samplePoint === 'concentrate' ? 'text-violet-500' : 'text-indigo-500'
                              )}
                              aria-hidden
                            />
                            {SAMPLE_POINT_LABELS[latest.samplePoint]}
                          </p>
                          <span className="num text-[11px] text-ink-500">{formatDate(latest.sampledAt)}</span>
                        </div>
                        <dl className="grid grid-cols-2 gap-px bg-ink-200/70">
                          {latest.measurements.slice(0, 6).map((measurement) => (
                            <div
                              key={measurement.code}
                              aria-label={`${measurement.code} ${measurement.value} ${measurement.unit}`}
                              title={measurement.name}
                              className="bg-white px-3 py-2"
                            >
                              <dt className="text-[10px] font-semibold uppercase tracking-wider text-ink-500">
                                {measurement.code}
                              </dt>
                              <dd
                                className={cn(
                                  'num mt-0.5 text-sm font-semibold',
                                  measurement.withinRange ? 'text-ink-900' : 'text-warning'
                                )}
                              >
                                {formatNumber(measurement.value)}
                                <span className="ml-1 text-[10px] font-normal text-ink-500">{measurement.unit}</span>
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    ))}
                </div>
              )}
            </Card>

            <Card className="xl:col-span-2" flush>
              <div className="flex items-center justify-between px-5 pt-5">
                <CardHeader title="Recent readings" description="Newest records for this plant" className="mb-3" />
                <Link
                  to="/readings"
                  className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800"
                >
                  View all <ArrowRight className="h-3 w-3" aria-hidden />
                </Link>
              </div>
              {data.recentReadings.length === 0 ? (
                <div className="px-5 pb-5">
                  <EmptyState title="No readings yet" />
                </div>
              ) : (
                <ul className="divide-y divide-ink-100 border-t border-ink-100">
                  {data.recentReadings.map((reading) => (
                    <li key={reading.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-ink-800">{SAMPLE_POINT_LABELS[reading.samplePoint]}</p>
                        <p className="num mt-0.5 text-[11px] text-ink-500">
                          {formatDateTime(reading.sampledAt)} · {reading.recordedBy.fullName}
                        </p>
                      </div>
                      <StatusPill
                        label={reading.status}
                        tone={reading.status === 'final' ? 'success' : reading.status === 'draft' ? 'warning' : 'neutral'}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>
        </div>
      )}
    </div>
  );
}

/** Membrane performance: observed salt rejection from the latest feed/permeate TDS. */
function PerformanceCard({
  performance,
  designRecovery,
}: {
  performance: DashboardSummary['performance'];
  designRecovery: number | null;
}) {
  if (!performance) {
    return (
      <Card>
        <CardHeader title="Membrane performance" description="Observed salt rejection" />
        <p className="text-xs text-ink-500">
          Needs a final feed and a final permeate reading with TDS, taken within an hour of each other.
        </p>
      </Card>
    );
  }

  const rejection = performance.saltRejectionPct;
  const tone = rejection >= 97 ? 'success' : rejection >= 95 ? 'warning' : 'danger';

  return (
    <Card>
      <CardHeader
        title="Membrane performance"
        description={`Latest TDS · ${formatDate(performance.permeateSampledAt)}`}
        action={
          <StatusPill
            label={tone === 'success' ? 'Healthy' : tone === 'warning' ? 'Watch' : 'Investigate'}
            tone={tone}
          />
        }
      />
      <div className="flex items-center gap-5">
        <RadialGauge value={rejection} min={90} max={100} label="Salt rejection" warn={95} good={97} size={156} />
        <dl className="num flex-1 space-y-2 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-ink-500">Feed TDS</dt>
            <dd className="font-semibold text-ink-900">{formatNumber(performance.feedTdsMgL, 0)} mg/L</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-ink-500">Permeate TDS</dt>
            <dd className="font-semibold text-ink-900">{formatNumber(performance.permeateTdsMgL, 1)} mg/L</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-ink-500">Salt passage</dt>
            <dd className="font-semibold text-ink-900">{performance.saltPassagePct.toFixed(2)}%</dd>
          </div>
          {designRecovery !== null ? (
            <div className="flex justify-between gap-2">
              <dt className="text-ink-500">Design recovery</dt>
              <dd className="font-semibold text-ink-900">{designRecovery}%</dd>
            </div>
          ) : null}
        </dl>
      </div>
    </Card>
  );
}

/** Dark hero with the live 3D vessel driven by this plant's numbers. */
function ProcessHero({
  plantName,
  performance,
  designRecovery,
}: {
  plantName: string;
  performance: DashboardSummary['performance'];
  designRecovery: number | null;
}) {
  const recovery = (designRecovery ?? 70) / 100;
  const rejection = performance ? performance.saltRejectionPct / 100 : 0.98;

  return (
    <section className="relative overflow-hidden rounded-[var(--radius-card)] bg-rail text-white shadow-lift">
      <div aria-hidden className="pointer-events-none absolute -left-32 -top-32 h-80 w-80 rounded-full bg-brand-600/25 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-40 right-10 h-80 w-80 rounded-full bg-brand-400/20 blur-3xl" />
      <div className="relative grid lg:grid-cols-[1fr_340px]">
        <div className="relative h-64 sm:h-72">
          <ProcessView recovery={recovery} rejection={rejection} compact />
          <div className="pointer-events-none absolute left-5 top-4 flex flex-wrap gap-3 text-[10px] font-semibold uppercase tracking-[0.14em]">
            <span className="flex items-center gap-1.5 text-indigo-300">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-400 shadow-[0_0_8px_var(--color-indigo-400)]" /> Feed
            </span>
            <span className="flex items-center gap-1.5 text-brand-300">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-400 shadow-[0_0_8px_var(--color-brand-400)]" /> Permeate
            </span>
            <span className="flex items-center gap-1.5 text-violet-300">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400 shadow-[0_0_8px_var(--color-violet-400)]" /> Concentrate
            </span>
          </div>
          <p className="pointer-events-none absolute bottom-3 left-5 text-[11px] text-ink-400">
            Live model · move the pointer to rotate
          </p>
        </div>
        <div className="relative flex flex-col justify-center gap-5 border-t border-white/10 p-6 lg:border-l lg:border-t-0">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand-400">Live process view</p>
            <p className="mt-1 text-lg font-semibold tracking-tight">{plantName}</p>
          </div>
          <dl className="grid grid-cols-2 gap-4">
            <HeroStat label="Salt rejection" value={performance ? `${performance.saltRejectionPct.toFixed(1)}%` : '—'} accent={streams.permeateGlow} />
            <HeroStat label="Design recovery" value={designRecovery !== null ? `${designRecovery}%` : '—'} accent={streams.feedGlow} />
            <HeroStat label="Feed TDS" value={performance ? `${formatNumber(performance.feedTdsMgL, 0)} mg/L` : '—'} accent={streams.feedGlow} />
            <HeroStat label="Permeate TDS" value={performance ? `${formatNumber(performance.permeateTdsMgL, 1)} mg/L` : '—'} accent={streams.permeateGlow} />
          </dl>
        </div>
      </div>
    </section>
  );
}

function HeroStat({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2.5 backdrop-blur">
      <dt className="text-[10px] font-medium uppercase tracking-[0.1em] text-ink-400">{label}</dt>
      <dd className="num mt-1 text-base font-semibold" style={{ textShadow: `0 0 18px ${accent}66` }}>
        {value}
      </dd>
    </div>
  );
}

function StockCard({ inventory }: { inventory: DashboardSummary['inventory'] }) {
  if (!inventory) return null;
  const low = inventory.belowReorder;

  return (
    <Card>
      <CardHeader
        title="Chemical stock"
        description="Products stocked at this plant"
        icon={<Package className="h-4 w-4" aria-hidden />}
        action={
          <Link to="/chemicals" className="text-xs font-medium text-brand-700 hover:text-brand-800">
            Open
          </Link>
        }
      />
      {inventory.items === 0 ? (
        <p className="text-xs text-ink-500">No chemicals are stocked at this plant yet.</p>
      ) : (
        <div className="flex items-center justify-between">
          <p className="text-sm text-ink-700">
            <span className="num font-semibold text-ink-900">{inventory.items}</span> products tracked
          </p>
          <StatusPill
            label={low === 0 ? 'Stock healthy' : `${low} at reorder level`}
            tone={low === 0 ? 'success' : 'warning'}
          />
        </div>
      )}
    </Card>
  );
}
