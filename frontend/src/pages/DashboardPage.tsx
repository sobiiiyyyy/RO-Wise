import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  DASHBOARD_WINDOWS,
  SAMPLE_POINT_LABELS,
  SAMPLE_POINTS,
  unitLabel,
  type DashboardSummary,
  type DashboardWindow,
  type SamplePoint,
} from '@ro-wise/shared';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardHeader } from '@/components/ui/Card';
import { Select } from '@/components/ui/Select';
import { KpiTile, StatStrip } from '@/components/ui/Stat';
import { StatusPill } from '@/components/ui/StatusPill';
import { DashboardSkeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { useListPlantsQuery } from '@/features/plants/api';
import { useGetSummaryQuery } from '@/features/dashboard/api';
import { formatDate, formatDateTime, formatDayMonth, formatNumber } from '@/lib/format';
import { cn } from '@/lib/cn';
import { TrendChart, type TrendSeriesDef } from '@/components/charts/TrendChart';
import { RadialGauge } from '@/components/charts/RadialGauge';
import { ProcessView } from '@/components/three/ProcessView';
import { palette, streams } from '@/lib/palette';
import { useListStockQuery } from '@/features/chemicals/api';
import { StockLevel } from '@/features/chemicals/components/StockLevel';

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
        title="Dashboard"
        description="Latest readings, membrane condition and chemical stock."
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
        <DashboardSkeleton />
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
          <ProcessHero data={data} designRecovery={data.plant.designRecoveryPct} />

          <StatStrip label="Key figures">
            <KpiTile
              title="Readings"
              caption={`Last ${data.windowDays} days`}
              value={data.kpis.readingsInWindow}
              footer={
                <span>
                  {data.kpis.drafts} draft, {data.kpis.voided} voided
                </span>
              }
            />
            <KpiTile
              title="Parameters covered"
              caption="Measured at least once"
              value={data.kpis.parametersRecorded}
            />
            <KpiTile
              title="Out of range"
              caption="Outside plausible limits"
              value={data.kpis.outOfRange}
              tone={data.kpis.outOfRange === 0 ? 'success' : 'warning'}
              footer={
                <StatusPill
                  label={data.kpis.outOfRange === 0 ? 'All plausible' : 'Review needed'}
                  tone={data.kpis.outOfRange === 0 ? 'success' : 'warning'}
                />
              }
            />
            <KpiTile
              title="Plants in scope"
              caption="Plants you can open"
              value={data.kpis.plantsInScope}
            />
          </StatStrip>

          <section className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader
                title="Water quality trend"
                description="The wider the gap between feed and permeate, the more salt the membranes reject."
              />
              {chartData.length === 0 ? (
                <EmptyState
                  title="No trend data in this window"
                  description="Record readings to build a trend, or widen the time window."
                  action={
                    <Link to="/readings" className="text-xs font-medium text-brand-700 underline">
                      Open water quality
                    </Link>
                  }
                />
              ) : (
                <>
                  <TrendChart data={chartData} series={trendSeries} />
                  <p className="mt-2 text-[11px] text-ink-500">
                    Feed uses the left axis, permeate the right. Click a name to hide its line; drag the bar to zoom.
                  </p>
                </>
              )}
            </Card>

            <div className="grid content-start gap-4">
              <PerformanceCard performance={data.performance} designRecovery={data.plant.designRecoveryPct} />
              <StockCard plantId={data.plant.id} inventory={data.inventory} />
            </div>
          </section>

          <section className="grid items-start gap-4 xl:grid-cols-5">
            <Card className="min-w-0 xl:col-span-3">
              <CardHeader title="Latest by sample point" description="From raw feed to final product. Values outside plausible limits are highlighted." />
              {data.latestByPoint.length === 0 ? (
                <EmptyState title="No readings yet" />
              ) : (
                <LatestTable latest={data.latestByPoint} />
              )}
            </Card>

            <Card className="min-w-0 xl:col-span-2" flush>
              <div className="flex items-center justify-between px-5 pt-5">
                <CardHeader title="Recent readings" description="Newest records for this plant" className="mb-3" />
                <Link
                  to="/readings"
                  className="mb-3 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:text-brand-800"
                >
                  View all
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
                          {formatDateTime(reading.sampledAt)}, {reading.recordedBy.fullName}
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
        description={`From TDS measured ${formatDate(performance.permeateSampledAt)}`}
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

/** Where each stream's figure sits beside its plume in the 3D model (wide screens; a row below it otherwise). */
const STREAMS = [
  { point: 'raw_feed', label: 'Feed', dot: 'bg-indigo-400', at: 'xl:right-[calc(50%+300px)] xl:top-[38%] xl:text-right' },
  { point: 'permeate', label: 'Permeate', dot: 'bg-brand-400', at: 'xl:left-[calc(50%+410px)] xl:top-[24%]' },
  { point: 'concentrate', label: 'Concentrate', dot: 'bg-violet-400', at: 'xl:left-[calc(50%+390px)] xl:top-[68%]' },
] as const;

/** The live 3D vessel with this plant's latest TDS written beside each stream. */
function ProcessHero({ data, designRecovery }: { data: DashboardSummary; designRecovery: number | null }) {
  // Feed and permeate come from the pair behind the salt rejection, so the figures on the page agree.
  const tds = (point: SamplePoint) => {
    if (data.performance && point === 'raw_feed') return data.performance.feedTdsMgL;
    if (data.performance && point === 'permeate') return data.performance.permeateTdsMgL;
    const latest = data.latestByPoint.find((entry) => entry.samplePoint === point);
    return latest?.measurements.find((entry) => entry.code === 'TDS')?.value;
  };

  return (
    <section className="relative overflow-hidden rounded-[var(--radius-card)] bg-rail text-white shadow-lift">
      <div className="h-56 sm:h-72 lg:h-80">
        <ProcessView
          recovery={(designRecovery ?? 70) / 100}
          rejection={data.performance ? data.performance.saltRejectionPct / 100 : 0.98}
          compact
        />
      </div>
      <dl className="grid grid-cols-3 border-t border-white/10 xl:static xl:block xl:border-0">
        {STREAMS.map(({ point, label, dot, at }) => {
          const value = tds(point);
          return (
            <div key={point} className={cn('px-3 py-3 xl:pointer-events-none xl:absolute xl:p-0', at)}>
              <dt className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] text-ink-300 sm:text-xs">
                <span aria-hidden className={cn('h-1.5 w-1.5 rounded-full', dot)} />
                <span>
                  {label}
                  <span className="max-sm:sr-only"> TDS</span>
                </span>
              </dt>
              <dd className="num mt-0.5 text-lg font-semibold tracking-tight xl:text-2xl">
                {formatNumber(value, 0)}
                {value === undefined ? null : <span className="ml-1 text-xs font-normal text-ink-300">mg/L</span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

/** Parameters down, sample points across: the way a laboratory sheet is compared. */
function LatestTable({ latest }: { latest: DashboardSummary['latestByPoint'] }) {
  const points = [...latest].sort((a, b) => SAMPLE_POINTS.indexOf(a.samplePoint) - SAMPLE_POINTS.indexOf(b.samplePoint));
  const parameters = new Map(points.flatMap((point) => point.measurements.map((entry) => [entry.code, entry] as const)));

  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="num w-full text-right text-xs sm:text-[13px]">
        <thead>
          <tr className="border-b border-ink-200 align-bottom">
            <th className="pb-2 text-left text-xs font-medium text-ink-500">Parameter</th>
            {points.map((point) => (
              <th key={point.samplePoint} className="pb-2 pl-2 text-[11px] font-semibold text-ink-800 sm:pl-3 sm:text-xs">
                {SAMPLE_POINT_LABELS[point.samplePoint]}
                <span className="block text-[11px] font-normal text-ink-500">{formatDayMonth(point.sampledAt)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...parameters.values()].map(({ code, name, unit }) => (
            <tr key={code} className="border-b border-ink-100 last:border-b-0">
              <th scope="row" className="py-1.5 text-left font-normal text-ink-700">
                <span className="max-sm:hidden">{name}</span>
                <abbr title={name} className="no-underline sm:hidden">{code}</abbr>
                <span className="ml-1 text-[10px] text-ink-500 sm:ml-1.5 sm:text-[11px]">{unitLabel(unit)}</span>
              </th>
              {points.map((point) => {
                const entry = point.measurements.find((candidate) => candidate.code === code);
                return (
                  <td
                    key={point.samplePoint}
                    aria-label={entry ? `${code} ${entry.value} ${unitLabel(unit)}` : `${code} not measured`}
                    className={cn('py-1.5 pl-2 sm:pl-3', entry && !entry.withinRange ? 'font-semibold text-warning' : 'text-ink-900')}
                  >
                    {entry ? formatNumber(entry.value) : '—'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StockCard({ plantId, inventory }: { plantId: string; inventory: DashboardSummary['inventory'] }) {
  const { data: stock } = useListStockQuery(plantId, { skip: !inventory });
  if (!inventory) return null;
  const low = inventory.belowReorder;

  return (
    <Card>
      <CardHeader
        title="Chemical stock"
        description="Lowest cover first"
        action={
          <Link to="/chemicals" className="text-xs font-medium text-brand-700 hover:text-brand-800">
            Open
          </Link>
        }
      />
      {inventory.items === 0 ? (
        <p className="text-xs text-ink-500">No chemicals are stocked at this plant yet.</p>
      ) : (
        <>
          <ul className="space-y-4">
            {[...(stock ?? [])]
              .sort((a, b) => (a.daysOfCover ?? Infinity) - (b.daysOfCover ?? Infinity))
              .slice(0, 5)
              .map((item) => (
                <li key={item.chemical.id}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="truncate text-ink-800">{item.chemical.name}</span>
                    <span className={cn('num shrink-0 font-semibold', item.belowReorder ? 'text-warning' : 'text-ink-900')}>
                      {item.daysOfCover === null ? `${formatNumber(item.balance, 1)} ${item.unit}` : `${formatNumber(item.daysOfCover, 0)} days`}
                    </span>
                  </div>
                  <StockLevel item={item} />
                </li>
              ))}
          </ul>
          <div className="mt-4">
            <StatusPill
              label={low === 0 ? 'No reorder needed' : `${low} of ${inventory.items} at reorder level`}
              tone={low === 0 ? 'success' : 'warning'}
            />
          </div>
        </>
      )}
    </Card>
  );
}
