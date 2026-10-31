import { useState } from 'react';
import { Plus } from 'lucide-react';
import {
  READING_STATUS_LABELS,
  SAMPLE_POINT_LABELS,
  SAMPLE_POINTS,
  type ReadingStatus,
  type SamplePoint,
} from '@ro-wise/shared';
import { useHasPermission } from '@/features/auth/hooks';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Select';
import { StatusPill } from '@/components/ui/StatusPill';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { useListPlantsQuery } from '@/features/plants/api';
import { useListReadingsQuery } from '@/features/water-quality/api';
import { ReadingFormModal } from '@/features/water-quality/components/ReadingFormModal';
import { ReadingDetailModal } from '@/features/water-quality/components/ReadingDetailModal';

const STATUS_TONE = {
  draft: 'warning',
  final: 'success',
  void: 'neutral',
} as const;

/** Laboratory register: every reading recorded for the plants in scope. */
export function ReadingsPage() {
  const [plantId, setPlantId] = useState('');
  const [samplePoint, setSamplePoint] = useState<'' | SamplePoint>('');
  const [status, setStatus] = useState<'' | ReadingStatus>('');

  const { data: plantsData } = useListPlantsQuery({ pageSize: 50 });
  const { data, isLoading, isError, refetch } = useListReadingsQuery({
    plantId: plantId || undefined,
    samplePoint: samplePoint || undefined,
    status: status || undefined,
    pageSize: 50,
  });

  const [formOpen, setFormOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | undefined>(undefined);

  const canCreate = useHasPermission('reading:create');
  const plants = plantsData?.items ?? [];
  const readings = data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Water quality"
        description="Laboratory readings by plant and sample point. A final reading is immutable."
        actions={
          canCreate ? (
            <Button onClick={() => setFormOpen(true)} disabled={plants.length === 0}>
              <Plus className="h-4 w-4" aria-hidden />
              Record reading
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Select
          aria-label="Filter by plant"
          className="h-9 w-56 text-xs"
          value={plantId}
          onChange={(event) => setPlantId(event.target.value)}
        >
          <option value="">All plants</option>
          {plants.map((plant) => (
            <option key={plant.id} value={plant.id}>
              {plant.name}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Filter by sample point"
          className="h-9 w-48 text-xs"
          value={samplePoint}
          onChange={(event) => setSamplePoint(event.target.value as '' | SamplePoint)}
        >
          <option value="">All sample points</option>
          {SAMPLE_POINTS.map((point) => (
            <option key={point} value={point}>
              {SAMPLE_POINT_LABELS[point]}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Filter by status"
          className="h-9 w-40 text-xs"
          value={status}
          onChange={(event) => setStatus(event.target.value as '' | ReadingStatus)}
        >
          <option value="">All statuses</option>
          <option value="draft">Draft</option>
          <option value="final">Final</option>
          <option value="void">Voided</option>
        </Select>

        {data ? (
          <span className="text-xs text-ink-500 dark:text-ink-400">
            {data.meta.total} record{data.meta.total === 1 ? '' : 's'}
          </span>
        ) : null}
      </div>

      {isError ? (
        <Alert tone="danger" title="Could not load readings">
          <button type="button" onClick={() => void refetch()} className="underline">
            Retry
          </button>
        </Alert>
      ) : isLoading ? (
        <Card>
          <Spinner label="Loading readings…" />
        </Card>
      ) : readings.length === 0 ? (
        <EmptyState
          title="No readings recorded yet"
          description={
            plants.length === 0
              ? 'You are not assigned to a plant yet, so there is nothing to record against.'
              : 'Record the first laboratory reading for one of your plants.'
          }
          action={
            canCreate && plants.length > 0 ? (
              <Button size="sm" onClick={() => setFormOpen(true)}>
                Record a reading
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-ink-200 text-[11px] uppercase tracking-wider text-ink-500 dark:border-ink-700 dark:text-ink-400">
                <th className="px-4 py-3 font-medium">Sampled</th>
                <th className="px-4 py-3 font-medium">Plant</th>
                <th className="px-4 py-3 font-medium">Point</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Params</th>
                <th className="px-4 py-3 font-medium">Recorded by</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-200/80 dark:divide-ink-700/70">
              {readings.map((reading) => (
                <tr key={reading.id} className="hover:bg-ink-50/60 dark:hover:bg-ink-700/30">
                  <td className="px-4 py-3 font-mono text-xs">
                    {new Date(reading.sampledAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs">{reading.plantName}</p>
                    <p className="font-mono text-[10px] text-ink-500 dark:text-ink-400">
                      {reading.plantCode}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs">{SAMPLE_POINT_LABELS[reading.samplePoint]}</td>
                  <td className="px-4 py-3">
                    <StatusPill
                      label={READING_STATUS_LABELS[reading.status]}
                      tone={STATUS_TONE[reading.status]}
                    />
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{reading.itemCount}</td>
                  <td className="px-4 py-3 text-xs">{reading.recordedBy.fullName}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setDetailId(reading.id)}
                      className="rounded-md px-2 py-1 text-[11px] font-medium text-brand-700 hover:bg-brand-600/10 dark:text-brand-300"
                    >
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <ReadingFormModal
        open={formOpen}
        plants={plants}
        defaultPlantId={plantId || undefined}
        onClose={() => setFormOpen(false)}
      />

      <ReadingDetailModal readingId={detailId} onClose={() => setDetailId(undefined)} />
    </div>
  );
}
