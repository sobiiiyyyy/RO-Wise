import { useState } from 'react';
import { Factory, Pencil, Plus, Search, Users } from 'lucide-react';
import {
  FEED_SOURCE_LABELS,
  PLANT_STATUS_LABELS,
  PLANT_ROLE_LABELS,
  type Plant,
} from '@ro-wise/shared';
import { useHasPermission, usePlantAccess } from '@/features/auth/hooks';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { StatusPill } from '@/components/ui/StatusPill';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { useDebounced } from '@/hooks/useDebounced';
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
  const searched = useDebounced(search);
  const { data, isLoading, isError, error, refetch } = useListPlantsQuery({ search: searched, pageSize: 50 });

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Plant | undefined>(undefined);
  const [membersFor, setMembersFor] = useState<Plant | undefined>(undefined);

  const canCreate = useHasPermission('plant:create');
  const canAtPlant = usePlantAccess();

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
    <div className="space-y-6">
      <PageHeader
        title="Plants"
        description="Staff only see the plants they are members of."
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
        <div className="relative w-full sm:max-w-xs">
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
          <span className="num text-xs text-ink-500">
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
        <TableSkeleton label="Loading plants…" columns={7} rows={3} />
      ) : plants.length === 0 ? (
        <EmptyState
          title={searched ? 'No plants match that search' : 'No plants yet'}
          description={
            searched
              ? 'Try a different name or code.'
              : 'A super administrator can create the first plant; membership then grants access.'
          }
          action={
            searched ? (
              <Button size="sm" variant="secondary" onClick={() => setSearch('')}>
                Clear search
              </Button>
            ) : canCreate ? (
              <Button size="sm" onClick={openCreate}>
                Create the first plant
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card flush className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table lg:min-w-[820px]">
              <thead>
                <tr>
                  <th>Plant</th>
                  <th>Feed source</th>
                  <th className="text-right">Capacity</th>
                  <th className="text-right">Design recovery</th>
                  <th>Configuration</th>
                  <th>Status</th>
                  <th>Your role</th>
                  <th className="text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {plants.map((plant) => (
                  <tr key={plant.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-600">
                          <Factory className="h-4 w-4" aria-hidden />
                        </span>
                        <div className="min-w-0 lg:min-w-36">
                          <p className="text-[13px] font-semibold text-ink-900">{plant.name}</p>
                          <p className="text-[11px] text-ink-500">
                            {plant.code}
                            {plant.location ? ` · ${plant.location}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td data-label="Feed source" className="text-[13px] text-ink-700">{FEED_SOURCE_LABELS[plant.feedSource]}</td>
                    <td data-label="Capacity" className="num text-right text-[13px] text-ink-700">
                      {plant.designCapacityM3h !== null ? `${plant.designCapacityM3h} m³/h` : '—'}
                    </td>
                    <td data-label="Design recovery" className="num text-right text-[13px] text-ink-700">
                      {plant.designRecoveryPct !== null ? `${plant.designRecoveryPct}%` : '—'}
                    </td>
                    <td data-label="Configuration" className="text-[12px] text-ink-500">
                      {plant.stages ? `${plant.stages}-stage` : '—'}
                      {plant.vesselsTotal ? ` · ${plant.vesselsTotal} vessels` : ''}
                      {plant.membraneModel ? ` · ${plant.membraneModel}` : ''}
                    </td>
                    <td data-label="Status">
                      <StatusPill label={PLANT_STATUS_LABELS[plant.status]} tone={STATUS_TONE[plant.status]} />
                    </td>
                    <td data-label="Your role" className="text-[13px] text-ink-700">
                      {plant.myRole ? PLANT_ROLE_LABELS[plant.myRole] : 'Admin (all plants)'}
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setMembersFor(plant)}
                          title="Members"
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-600 transition hover:bg-ink-100 hover:text-ink-900"
                        >
                          <Users className="h-3.5 w-3.5" aria-hidden />
                          {plant.memberCount}
                        </button>
                        {canAtPlant(plant.id, 'plant:update') ? (
                          <button
                            type="button"
                            onClick={() => openEdit(plant)}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 transition hover:bg-brand-50"
                          >
                            <Pencil className="h-3 w-3" aria-hidden />
                            Edit
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
        canManage={canAtPlant(membersFor?.id, 'plant:members:manage')}
        onClose={() => setMembersFor(undefined)}
      />
    </div>
  );
}
