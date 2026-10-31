import { useState } from 'react';
import { Plus, Search, Users } from 'lucide-react';
import {
  FEED_SOURCE_LABELS,
  PLANT_STATUS_LABELS,
  PLANT_ROLE_LABELS,
  type Plant,
} from '@ro-wise/shared';
import { useHasPermission } from '@/features/auth/hooks';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { StatusPill } from '@/components/ui/StatusPill';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { useListPlantsQuery } from '@/features/plants/api';
import { PlantFormModal } from '@/features/plants/components/PlantFormModal';
import { PlantMembersModal } from '@/features/plants/components/PlantMembersModal';

const STATUS_TONE = {
  active: 'success',
  commissioning: 'warning',
  archived: 'neutral',
} as const;

/** Plant register: the entry point to every operational record in the system. */
export function PlantsPage() {
  const [search, setSearch] = useState('');
  const { data, isLoading, isError, error, refetch } = useListPlantsQuery({ search, pageSize: 50 });

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Plant | undefined>(undefined);
  const [membersFor, setMembersFor] = useState<Plant | undefined>(undefined);

  const canCreate = useHasPermission('plant:create');
  const canEdit = useHasPermission('plant:update');
  const canManageMembers = useHasPermission('plant:members:manage');

  const plants = data?.items ?? [];

  function openCreate() {
    setEditing(undefined);
    setFormOpen(true);
  }

  function openEdit(plant: Plant) {
    setEditing(plant);
    setFormOpen(true);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Plants"
        description="Every water-quality record belongs to a plant, and visibility follows membership."
        actions={
          canCreate ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden />
              New plant
            </Button>
          ) : undefined
        }
      />

      <div className="flex items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"
            aria-hidden
          />
          <Input
            aria-label="Search plants"
            placeholder="Search by name or code"
            className="pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {data ? (
          <span className="text-xs text-ink-500 dark:text-ink-400">
            {data.meta.total} plant{data.meta.total === 1 ? '' : 's'}
          </span>
        ) : null}
      </div>

      {isError ? (
        <Alert tone="danger" title="Could not load plants">
          {String((error as { message?: string })?.message ?? 'Please try again.')}{' '}
          <button type="button" onClick={() => void refetch()} className="underline">
            Retry
          </button>
        </Alert>
      ) : isLoading ? (
        <Card>
          <Spinner label="Loading plants…" />
        </Card>
      ) : plants.length === 0 ? (
        <EmptyState
          title={search ? 'No plants match that search' : 'No plants yet'}
          description={
            search
              ? 'Try a different name or code.'
              : 'A super administrator can create the first plant; membership then grants access.'
          }
          action={
            canCreate && !search ? (
              <Button size="sm" onClick={openCreate}>
                Create the first plant
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-ink-200 text-[11px] uppercase tracking-wider text-ink-500 dark:border-ink-700 dark:text-ink-400">
                <th className="px-4 py-3 font-medium">Plant</th>
                <th className="px-4 py-3 font-medium">Feed</th>
                <th className="px-4 py-3 font-medium">Capacity</th>
                <th className="px-4 py-3 font-medium">Recovery</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Your role</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-200/80 dark:divide-ink-700/70">
              {plants.map((plant) => (
                <tr key={plant.id} className="hover:bg-ink-50/60 dark:hover:bg-ink-700/30">
                  <td className="px-4 py-3">
                    <p className="text-xs font-medium">{plant.name}</p>
                    <p className="font-mono text-[11px] text-ink-500 dark:text-ink-400">
                      {plant.code}
                      {plant.location ? ` · ${plant.location}` : ''}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-600 dark:text-ink-300">
                    {FEED_SOURCE_LABELS[plant.feedSource]}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {plant.designCapacityM3h !== null ? `${plant.designCapacityM3h} m³/h` : '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {plant.designRecoveryPct !== null ? `${plant.designRecoveryPct}%` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill
                      label={PLANT_STATUS_LABELS[plant.status]}
                      tone={STATUS_TONE[plant.status]}
                    />
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-600 dark:text-ink-300">
                    {plant.myRole ? PLANT_ROLE_LABELS[plant.myRole] : 'Admin (all plants)'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setMembersFor(plant)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-ink-600 hover:bg-ink-200/60 dark:text-ink-300 dark:hover:bg-ink-700/60"
                      >
                        <Users className="h-3 w-3" aria-hidden />
                        {plant.memberCount}
                      </button>
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => openEdit(plant)}
                          className="rounded-md px-2 py-1 text-[11px] font-medium text-brand-700 hover:bg-brand-600/10 dark:text-brand-300"
                        >
                          Edit
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <PlantFormModal
        open={formOpen}
        plant={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(undefined);
        }}
      />

      <PlantMembersModal
        plant={membersFor}
        open={Boolean(membersFor)}
        canManage={canManageMembers}
        onClose={() => setMembersFor(undefined)}
      />
    </div>
  );
}
