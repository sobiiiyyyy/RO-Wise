import { useEffect, useState } from 'react';
import { Eye, Plus } from 'lucide-react';
import {
  READING_STATUS_LABELS,
  SAMPLE_POINT_LABELS,
  SAMPLE_POINTS,
  type ReadingStatus,
  type SamplePoint,
} from '@ro-wise/shared';
import { usePlantAccess } from '@/features/auth/hooks';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Select';
import { StatusPill } from '@/components/ui/StatusPill';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { useListPlantsQuery } from '@/features/plants/api';
import { useListReadingsQuery } from '@/features/water-quality/api';
import { ReadingFormModal } from '@/features/water-quality/components/ReadingFormModal';
import { ReadingDetailModal } from '@/features/water-quality/components/ReadingDetailModal';
import { Pagination } from '@/components/ui/Pagination';
import { formatDateTime } from '@/lib/format';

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
  const [page, setPage] = useState(1);

  // Any filter change starts again from the first page.
  useEffect(() => setPage(1), [plantId, samplePoint, status]);

  const { data: plantsData } = useListPlantsQuery({ pageSize: 50 });
  const { data, isLoading, isError, refetch } = useListReadingsQuery({
    plantId: plantId || undefined,
    samplePoint: samplePoint || undefined,
    status: status || undefined,
    page,
    pageSize: 25,
  });

  const [formOpen, setFormOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | undefined>(undefined);

  const canAtPlant = usePlantAccess();
  const plants = plantsData?.items ?? [];
  const writablePlants = plants.filter(plant => canAtPlant(plant.id, 'reading:create'));
  const canCreate = writablePlants.length > 0;
  const readings = data?.items ?? [];
  const filtered = Boolean(plantId || samplePoint || status);

  function clearFilters() {
    setPlantId('');
    setSamplePoint('');
    setStatus('');
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Water quality"
        description="Laboratory readings by plant and sample point. A final reading cannot be edited. To correct one, void it and record a new one."
        actions={
          canCreate ? (
            <Button onClick={() => setFormOpen(true)} disabled={plants.length === 0}>
              <Plus className="h-4 w-4" aria-hidden />
              Record reading
            </Button>
          ) : undefined
        }
      />

      {/* Widths live on wrappers: the Select primitive is w-full. */}
      <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-card)] border border-ink-200 bg-white p-2 shadow-soft">
        <div className="w-full sm:w-56">
          <Select
            aria-label="Filter by plant"
            className="text-[13px]"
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
        </div>

        <div className="w-full sm:w-48">
          <Select
            aria-label="Filter by sample point"
            className="text-[13px]"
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
        </div>

        <div className="w-full sm:w-40">
          <Select
            aria-label="Filter by status"
            className="text-[13px]"
            value={status}
            onChange={(event) => setStatus(event.target.value as '' | ReadingStatus)}
          >
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="final">Final</option>
            <option value="void">Voided</option>
          </Select>
        </div>

        {data ? (
          <span className="num ml-auto pr-2 text-xs text-ink-500">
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
        <TableSkeleton label="Loading readings…" columns={6} rows={10} />
      ) : readings.length === 0 ? (
        <EmptyState
          title={filtered ? 'No readings match these filters' : 'No readings recorded yet'}
          description={
            filtered
              ? 'Clear the filters to see every reading for your plants.'
              : plants.length === 0
                ? 'You are not assigned to a plant yet, so there is nothing to record against.'
                : 'Record the first laboratory reading for one of your plants.'
          }
          action={
            filtered ? (
              <Button size="sm" variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : canCreate && plants.length > 0 ? (
              <Button size="sm" onClick={() => setFormOpen(true)}>
                Record a reading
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
                  <th>Sampled</th>
                  <th>Plant</th>
                  <th>Sample point</th>
                  <th>Status</th>
                  <th className="text-right">Params</th>
                  <th>Recorded by</th>
                  <th className="text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {readings.map((reading) => (
                  <tr key={reading.id}>
                    <td className="num whitespace-nowrap text-[13px] text-ink-700">{formatDateTime(reading.sampledAt)}</td>
                    <td data-label="Plant">
                      <p className="text-[13px] font-medium text-ink-900">{reading.plantName}</p>
                      <p className="text-[11px] text-ink-500">{reading.plantCode}</p>
                    </td>
                    <td data-label="Sample point" className="text-[13px] text-ink-700">{SAMPLE_POINT_LABELS[reading.samplePoint]}</td>
                    <td data-label="Status">
                      <StatusPill label={READING_STATUS_LABELS[reading.status]} tone={STATUS_TONE[reading.status]} />
                    </td>
                    <td data-label="Params" className="num text-right text-[13px] text-ink-700">{reading.itemCount}</td>
                    <td data-label="Recorded by" className="text-[13px] text-ink-700">{reading.recordedBy.fullName}</td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => setDetailId(reading.id)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 transition hover:bg-brand-50"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden />
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data ? <Pagination meta={data.meta} onPage={setPage} noun="readings" /> : null}
        </Card>
      )}

      <ReadingFormModal
        open={formOpen}
        plants={writablePlants}
        defaultPlantId={canAtPlant(plantId, 'reading:create') ? plantId : writablePlants[0]?.id}
        onClose={() => setFormOpen(false)}
      />

      <ReadingDetailModal readingId={detailId} onClose={() => setDetailId(undefined)} />
    </div>
  );
}
