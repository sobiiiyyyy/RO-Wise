import { Activity, Database, Droplets, Server } from 'lucide-react';
import { Card, CardHeader } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { Stat } from '@/components/ui/Stat';
import { StatusPill } from '@/components/ui/StatusPill';
import { useGetDatabaseHealthQuery, useGetHealthQuery } from '@/features/health/api';

/**
 * Phase 0 landing page: proves the full request chain works and previews the
 * shape of the application shell that Phase 3 will build out.
 */
export function HomePage() {
  const health = useGetHealthQuery();
  const database = useGetDatabaseHealthQuery();

  const apiOnline = health.isSuccess;
  const databaseOnline = database.isSuccess;

  return (
    <div className="min-h-full">
      <header className="border-b border-ink-200/70 bg-white/70 backdrop-blur dark:border-ink-700/60 dark:bg-ink-900/70">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Droplets className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h1 className="text-base font-semibold tracking-tight">RO-Wise</h1>
              <p className="text-xs text-ink-500 dark:text-ink-400">
                Reverse osmosis operations &amp; chemical dosing management
              </p>
            </div>
          </div>
          <StatusPill
            label={apiOnline && databaseOnline ? 'All systems operational' : 'Checking services'}
            tone={apiOnline && databaseOnline ? 'success' : 'warning'}
            pulse
          />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        <section className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader
              title="Application programming interface"
              description="Express service, request envelope and security middleware"
              action={
                <Server className="h-4 w-4 text-ink-400" aria-hidden />
              }
            />
            {health.isError ? (
              <ErrorState
                title="API unreachable"
                message="Start the backend with: npm run dev:api"
                onRetry={() => void health.refetch()}
              />
            ) : (
              <dl className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-ink-500 dark:text-ink-400">Status</span>
                  <StatusPill
                    label={health.isLoading ? 'Connecting…' : (health.data?.status ?? 'unknown')}
                    tone={apiOnline ? 'success' : 'neutral'}
                  />
                </div>
                <Stat label="Environment" value={health.data?.environment ?? '—'} />
                <Stat
                  label="Uptime"
                  value={health.data ? formatUptime(health.data.uptimeSeconds) : '—'}
                />
              </dl>
            )}
          </Card>

          <Card>
            <CardHeader
              title="PostgreSQL"
              description="Schema, migrations and query latency"
              action={<Database className="h-4 w-4 text-ink-400" aria-hidden />}
            />
            {database.isError ? (
              <ErrorState
                title="Database unreachable"
                message="Start PostgreSQL with: npm run db:up"
                onRetry={() => void database.refetch()}
              />
            ) : (
              <dl className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-ink-500 dark:text-ink-400">Status</span>
                  <StatusPill
                    label={database.isLoading ? 'Connecting…' : (database.data?.status ?? 'unknown')}
                    tone={databaseOnline ? 'success' : 'neutral'}
                  />
                </div>
                <Stat label="Engine" value={database.data?.version ?? '—'} />
                <Stat
                  label="Round trip"
                  value={database.data ? `${database.data.latencyMs} ms` : '—'}
                />
              </dl>
            )}
          </Card>
        </section>

        <Card>
          <CardHeader
            title="FYP-I mid-semester scope"
            description="Delivered in phases; each phase is built, run and tested before the next one starts"
            action={<Activity className="h-4 w-4 text-ink-400" aria-hidden />}
          />
          <ol className="grid gap-2 sm:grid-cols-2">
            {PHASES.map((phase) => (
              <li
                key={phase.id}
                className="flex items-start gap-3 rounded-lg border border-ink-200/70 p-3 dark:border-ink-700/60"
              >
                <span
                  className={
                    phase.done
                      ? 'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-[10px] font-bold text-success'
                      : 'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink-200/70 text-[10px] font-bold text-ink-500 dark:bg-ink-700/60'
                  }
                >
                  {phase.done ? '✓' : phase.id}
                </span>
                <div>
                  <p className="text-xs font-semibold">{phase.title}</p>
                  <p className="text-xs text-ink-500 dark:text-ink-400">{phase.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </main>

      <footer className="mx-auto max-w-5xl px-6 pb-8 text-xs text-ink-500 dark:text-ink-400">
        SZABIST University · Karachi · BSCS Final Year Project 2026
      </footer>
    </div>
  );
}

function formatUptime(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

interface PhaseEntry {
  id: number;
  title: string;
  detail: string;
  done: boolean;
}

const PHASES: PhaseEntry[] = [
  { id: 1, title: 'Foundation', detail: 'Monorepo, API core, database lifecycle', done: true },
  { id: 2, title: 'Database schema', detail: 'Migrations, seeds, ERD', done: false },
  { id: 3, title: 'Authentication & RBAC', detail: 'Sessions, roles, permissions', done: false },
  { id: 4, title: 'Application shell', detail: 'Redux, routing, guards', done: false },
  { id: 5, title: 'Plants', detail: 'Configuration and membership', done: false },
  { id: 6, title: 'Water quality', detail: 'Readings, history, validation', done: false },
  { id: 7, title: 'Dashboard', detail: 'KPIs and trends', done: false },
  { id: 8, title: 'Unit conversion', detail: 'Calculation engine seed', done: false },
];
