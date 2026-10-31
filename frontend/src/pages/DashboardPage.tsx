import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertTriangle, Beaker, FileText } from 'lucide-react';
import {
  DASHBOARD_WINDOWS,
  SAMPLE_POINT_LABELS,
  type DashboardWindow,
} from '@ro-wise/shared';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardHeader } from '@/components/ui/Card';
import { Select } from '@/components/ui/Select';
import { Stat } from '@/components/ui/Stat';
import { StatusPill } from '@/components/ui/StatusPill';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { useListPlantsQuery } from '@/features/plants/api';
import { useGetSummaryQuery } from '@/features/dashboard/api';

/** Brand colours as literal hex — Recharts cannot read CSS custom properties. */
const SERIES_COLOURS = ['#0e7490', '#38bdf8', '#a16207'];

export function DashboardPage() {
  const [plantId, setPlantId] = useState('');
  const [days, setDays] = useState<DashboardWindow>(30);

  const { data: plantsData } = useListPlantsQuery({ pageSize: 50 });
  const { data, isLoading, isError, refetch } = useGetSummaryQuery({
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

  const seriesKeys = useMemo(
    () =>
      (data?.trends ?? []).map(
        (series) => `${series.parameter.code} ${SAMPLE_POINT_LABELS[series.samplePoint]}`
      ),
    [data]
  );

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
    <div className="space-y-5">
      <PageHeader
        title="Dashboard"
        description="Operational picture for one plant: what was recorded, what looks wrong, and how quality is moving."
        actions={
          <div className="flex items-center gap-2">
            <Select
              aria-label="Select plant"
              className="h-9 w-56 text-xs"
              value={plantId}
              onChange={(event) => setPlantId(event.target.value)}
            >
              <option value="">{data?.plant ? data.plant.name : 'All plants'}</option>
              {plants
                .filter((plant) => plant.id !== data?.plant?.id)
                .map((plant) => (
                  <option key={plant.id} value={plant.id}>
                    {plant.name}
                  </option>
                ))}
            </Select>

            <Select
              aria-label="Select window"
              className="h-9 w-32 text-xs"
              value={days}
              onChange={(event) => setDays(Number(event.target.value) as DashboardWindow)}
            >
              {DASHBOARD_WINDOWS.map((window) => (
                <option key={window} value={window}>
                  Last {window}d
                </option>
              ))}
            </Select>
          </div>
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
        <>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader
                title={`Readings (${data.windowDays}d)`}
                description={data.plant.code}
                action={<FileText className="h-4 w-4 text-ink-400" aria-hidden />}
              />
              <Stat label="Recorded" value={data.kpis.readingsInWindow} />
              <p className="mt-2 text-[11px] text-ink-500 dark:text-ink-400">
                {data.kpis.drafts} draft · {data.kpis.voided} voided
              </p>
            </Card>

            <Card>
              <CardHeader
                title="Parameters"
                description="Distinct measurements in the window"
                action={<Beaker className="h-4 w-4 text-ink-400" aria-hidden />}
              />
              <Stat label="Covered" value={data.kpis.parametersRecorded} />
            </Card>

            <Card>
              <CardHeader
                title="Out of range"
                description="Outside the plausibility bounds"
                action={<AlertTriangle className="h-4 w-4 text-ink-400" aria-hidden />}
              />
              <div className="flex items-end justify-between">
                <Stat label="Measurements" value={data.kpis.outOfRange} />
                <StatusPill
                  label={data.kpis.outOfRange === 0 ? 'All plausible' : 'Review needed'}
                  tone={data.kpis.outOfRange === 0 ? 'success' : 'warning'}
                />
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Plants in scope"
                description="Memberships available to you"
                action={<Activity className="h-4 w-4 text-ink-400" aria-hidden />}
              />
              <Stat label="Total" value={data.kpis.plantsInScope} />
            </Card>
          </section>

          <Card>
            <CardHeader
              title="Water quality trend"
              description="Feed versus permeate — the gap is the rejection the plant is achieving"
            />
            {chartData.length === 0 ? (
              <EmptyState
                title="No trend data in this window"
                description="Record readings to build a trend, or widen the time window."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(120,120,120,0.2)" />
                    <XAxis
                      dataKey="sampledAt"
                      tick={{ fontSize: 10 }}
                      tickFormatter={(value: string) =>
                        new Date(value).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })
                      }
                    />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip
                      labelFormatter={(value) => new Date(String(value)).toLocaleString()}
                      contentStyle={{ fontSize: 12, borderRadius: 8 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    {seriesKeys.map((key, index) => (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        stroke={SERIES_COLOURS[index % SERIES_COLOURS.length]}
                        strokeWidth={2}
                        dot={false}
                        connectNulls
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <section className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="Latest by sample point" description="Current condition of the plant" />
              {data.latestByPoint.length === 0 ? (
                <EmptyState title="No readings yet" />
              ) : (
                <ul className="space-y-3">
                  {data.latestByPoint.map((latest) => (
                    <li
                      key={latest.samplePoint}
                      className="rounded-lg border border-ink-200/70 p-3 dark:border-ink-700/60"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-medium">{SAMPLE_POINT_LABELS[latest.samplePoint]}</p>
                        <span className="font-mono text-[10px] text-ink-500 dark:text-ink-400">
                          {new Date(latest.sampledAt).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {latest.measurements.slice(0, 5).map((measurement) => (
                          <span
                            key={measurement.code}
                            className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[10px] dark:bg-ink-800"
                            title={measurement.name}
                          >
                            {measurement.code} {measurement.value}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card>
              <CardHeader title="Recent readings" description="Newest records in scope" />
              {data.recentReadings.length === 0 ? (
                <EmptyState title="No readings yet" />
              ) : (
                <ul className="divide-y divide-ink-200/80 text-xs dark:divide-ink-700/70">
                  {data.recentReadings.map((reading) => (
                    <li key={reading.id} className="flex items-center justify-between py-2">
                      <div>
                        <p className="font-medium">{SAMPLE_POINT_LABELS[reading.samplePoint]}</p>
                        <p className="font-mono text-[10px] text-ink-500 dark:text-ink-400">
                          {new Date(reading.sampledAt).toLocaleString()}
                        </p>
                      </div>
                      <StatusPill
                        label={reading.status}
                        tone={
                          reading.status === 'final'
                            ? 'success'
                            : reading.status === 'draft'
                              ? 'warning'
                              : 'neutral'
                        }
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>
        </>
      )}
    </div>
  );
}
