import { Activity, Database, Factory, ShieldCheck } from 'lucide-react';
import { PLANT_ROLE_LABELS } from '@ro-wise/shared';
import { useAppSelector } from '@/app/hooks';
import { selectCurrentUser } from '@/features/auth/authSlice';
import { Card, CardHeader } from '@/components/ui/Card';
import { Stat } from '@/components/ui/Stat';
import { StatusPill } from '@/components/ui/StatusPill';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { useGetDatabaseHealthQuery, useGetHealthQuery } from '@/features/health/api';

/**
 * Landing page after sign-in.
 *
 * Phase 3 shows the session's effective scope — who you are, what you may do and
 * which plants you can see. Phases 4–6 replace the placeholder panels with real
 * operational data; the layout is already the final one.
 */
export function DashboardPage() {
  const user = useAppSelector(selectCurrentUser);
  const health = useGetHealthQuery();
  const database = useGetDatabaseHealthQuery();

  const firstName = user?.fullName.split(' ')[0] ?? 'there';

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${firstName}`}
        description="Overview of your operational scope and system status."
      />

      <section className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader title="Account" description="Identity and effective role" />
          <div className="space-y-3">
            <Stat label="Name" value={user?.fullName ?? '—'} />
            <Stat label="Role" value={user?.globalRole === 'super_admin' ? 'Super Admin' : 'User'} />
            <Stat label="Permissions" value={user?.permissions.length ?? 0} hint="from role + plant membership" />
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Plants in scope"
            description="Membership determines which records you can reach"
            action={<Factory className="h-4 w-4 text-ink-400" aria-hidden />}
          />
          {user && user.plants.length > 0 ? (
            <ul className="space-y-2">
              {user.plants.map((plant) => (
                <li
                  key={plant.plantId}
                  className="flex items-center justify-between rounded-lg border border-ink-200/70 px-3 py-2 dark:border-ink-700/60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">{plant.name}</p>
                    <p className="font-mono text-[10px] text-ink-500 dark:text-ink-400">
                      {plant.code}
                    </p>
                  </div>
                  <StatusPill label={PLANT_ROLE_LABELS[plant.role]} tone="brand" />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="No plant assignments"
              description="An administrator must add you to a plant before you can record or review data."
            />
          )}
        </Card>

        <Card>
          <CardHeader
            title="System status"
            description="Live checks against the API and database"
            action={<Activity className="h-4 w-4 text-ink-400" aria-hidden />}
          />
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs text-ink-500 dark:text-ink-400">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                API
              </span>
              <StatusPill
                label={health.isLoading ? 'Checking…' : health.isSuccess ? 'Operational' : 'Down'}
                tone={health.isSuccess ? 'success' : health.isLoading ? 'neutral' : 'danger'}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs text-ink-500 dark:text-ink-400">
                <Database className="h-3.5 w-3.5" aria-hidden />
                PostgreSQL
              </span>
              <StatusPill
                label={
                  database.isLoading
                    ? 'Checking…'
                    : database.isSuccess
                      ? (database.data.version ?? 'Operational')
                      : 'Down'
                }
                tone={database.isSuccess ? 'success' : database.isLoading ? 'neutral' : 'danger'}
              />
            </div>
            {health.data ? (
              <Stat label="Environment" value={health.data.environment} />
            ) : null}
          </div>
        </Card>
      </section>

      <Card>
        <CardHeader
          title="Phase 3 complete — application shell"
          description="Authentication, session handling and navigation are live. Operational modules land next."
        />
        <ul className="grid gap-2 text-xs text-ink-600 sm:grid-cols-2 dark:text-ink-300">
          <li>· Plants and configuration (Phase 4)</li>
          <li>· Water-quality records (Phase 5)</li>
          <li>· Dashboard analytics (Phase 6)</li>
          <li>· Unit conversion tools (Phase 7)</li>
        </ul>
      </Card>
    </div>
  );
}
