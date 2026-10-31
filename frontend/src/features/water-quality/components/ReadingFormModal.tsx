import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import {
  SAMPLE_POINT_LABELS,
  SAMPLE_POINTS,
  type CreateReadingInput,
  type Plant,
  type SamplePoint,
  type WaterQualityParameter,
} from '@ro-wise/shared';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Alert } from '@/components/ui/Alert';
import { ApiError } from '@/lib/errors';
import { useCreateReadingMutation, useListParametersQuery } from '../api';

interface Row {
  key: number;
  parameterId: string;
  value: string;
}

interface ReadingFormModalProps {
  open: boolean;
  plants: Plant[];
  defaultPlantId?: string | undefined;
  onClose: () => void;
}

/** Local `datetime-local` value for "now", which is the usual case for a fresh sample. */
function nowLocal(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
}

/**
 * Reading entry.
 *
 * The measurement rows are dynamic: the operator adds only the parameters they
 * actually analysed. Values are validated twice — here for fast feedback, and by the
 * API, which is the authority (it also checks plausibility bounds and duplicates).
 */
export function ReadingFormModal({ open, plants, defaultPlantId, onClose }: ReadingFormModalProps) {
  const { data: parameters, isLoading: parametersLoading } = useListParametersQuery();
  const [createReading, { isLoading }] = useCreateReadingMutation();

  const [plantId, setPlantId] = useState(defaultPlantId ?? plants[0]?.id ?? '');
  const [samplePoint, setSamplePoint] = useState<SamplePoint>('raw_feed');
  const [sampledAt, setSampledAt] = useState(nowLocal());
  const [status, setStatus] = useState<'draft' | 'final'>('final');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [nextKey, setNextKey] = useState(1);

  const parameterById = useMemo(
    () => new Map((parameters ?? []).map((parameter) => [parameter.id, parameter])),
    [parameters]
  );

  const usedIds = new Set(rows.map((row) => row.parameterId));
  const available = (parameters ?? []).filter((parameter) => !usedIds.has(parameter.id));

  function addRow(parameter: WaterQualityParameter) {
    setRows((current) => [...current, { key: nextKey, parameterId: parameter.id, value: '' }]);
    setNextKey((key) => key + 1);
  }

  function updateValue(key: number, value: string) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, value } : row)));
  }

  function removeRow(key: number) {
    setRows((current) => current.filter((row) => row.key !== key));
  }

  function reset() {
    setRows([]);
    setNotes('');
    setSampledAt(nowLocal());
    setStatus('final');
    setError(null);
    setNextKey(1);
  }

  async function submit() {
    setError(null);

    if (rows.length === 0) {
      setError('Record at least one parameter.');
      return;
    }

    const empty = rows.find((row) => row.value.trim() === '');
    if (empty) {
      const parameter = parameterById.get(empty.parameterId);
      setError(`Enter a value for ${parameter?.name ?? 'every selected parameter'}.`);
      return;
    }

    const payload: CreateReadingInput = {
      plantId,
      samplePoint,
      // datetime-local has no zone; interpreting it as local time is what the operator
      // means by "8 am".
      sampledAt: new Date(sampledAt).toISOString(),
      status,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      items: rows.map((row) => ({
        parameterId: row.parameterId,
        value: Number(row.value),
        unit: parameterById.get(row.parameterId)?.canonicalUnit ?? '',
      })),
    };

    try {
      await createReading(payload).unwrap();
      toast.success(status === 'final' ? 'Reading recorded' : 'Draft saved');
      reset();
      onClose();
    } catch (submitError) {
      const apiError = ApiError.from(submitError);
      // Surface the API's field-level detail; it knows the parameter names.
      const details = (apiError as ApiError & { details?: { message: string }[] }).details;
      setError(details?.map((detail) => detail.message).join(' · ') ?? apiError.message);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="lg"
      title="Record a reading"
      description="Values are checked against the parameter master when saved."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={isLoading}>
            {status === 'final' ? 'Save final reading' : 'Save draft'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <Alert tone="danger" title="Cannot save">
            {error}
          </Alert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plant" htmlFor="plantId" required>
            <Select
              id="plantId"
              value={plantId}
              onChange={(event) => setPlantId(event.target.value)}
            >
              {plants.map((plant) => (
                <option key={plant.id} value={plant.id}>
                  {plant.name} ({plant.code})
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Sample point" htmlFor="samplePoint" required>
            <Select
              id="samplePoint"
              value={samplePoint}
              onChange={(event) => setSamplePoint(event.target.value as SamplePoint)}
            >
              {SAMPLE_POINTS.map((point) => (
                <option key={point} value={point}>
                  {SAMPLE_POINT_LABELS[point]}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Sampled at" htmlFor="sampledAt" required>
            <Input
              id="sampledAt"
              type="datetime-local"
              value={sampledAt}
              onChange={(event) => setSampledAt(event.target.value)}
            />
          </Field>

          <Field label="Status" htmlFor="status" hint="A final reading cannot be edited afterwards.">
            <Select
              id="status"
              value={status}
              onChange={(event) => setStatus(event.target.value as 'draft' | 'final')}
            >
              <option value="final">Final</option>
              <option value="draft">Draft</option>
            </Select>
          </Field>
        </div>

        <section className="space-y-2 rounded-xl border border-ink-200 p-4 dark:border-ink-700">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-ink-700 dark:text-ink-300">Measurements</h3>
            <Select
              aria-label="Add a parameter"
              className="h-8 w-56 text-xs"
              value=""
              disabled={parametersLoading || available.length === 0}
              onChange={(event) => {
                const parameter = parameterById.get(event.target.value);
                if (parameter) addRow(parameter);
              }}
            >
              <option value="">
                {parametersLoading ? 'Loading…' : 'Add parameter…'}
              </option>
              {available.map((parameter) => (
                <option key={parameter.id} value={parameter.id}>
                  {parameter.name}
                </option>
              ))}
            </Select>
          </div>

          {rows.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-500 dark:text-ink-400">
              No parameters added yet. Pick one above to start recording.
            </p>
          ) : (
            <ul className="divide-y divide-ink-200 dark:divide-ink-700">
              {rows.map((row) => {
                const parameter = parameterById.get(row.parameterId);
                const numeric = row.value.trim() === '' ? null : Number(row.value);
                const outOfRange =
                  parameter && numeric !== null
                    ? (parameter.minAllowed !== null && numeric < parameter.minAllowed) ||
                      (parameter.maxAllowed !== null && numeric > parameter.maxAllowed)
                    : false;

                return (
                  <li key={row.key} className="flex flex-wrap items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium">{parameter?.name}</p>
                      <p className="text-[11px] text-ink-500 dark:text-ink-400">
                        {parameter?.canonicalUnit}
                        {parameter && parameter.minAllowed !== null && parameter.maxAllowed !== null
                          ? ` · plausible ${parameter.minAllowed}–${parameter.maxAllowed}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Input
                        aria-label={`${parameter?.name} value`}
                        type="number"
                        step="any"
                        className={`h-9 w-32 ${outOfRange ? 'border-danger' : ''}`}
                        invalid={outOfRange}
                        value={row.value}
                        onChange={(event) => updateValue(row.key, event.target.value)}
                      />
                      <span className="w-14 text-[11px] text-ink-500 dark:text-ink-400">
                        {parameter?.canonicalUnit}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeRow(row.key)}
                        aria-label={`Remove ${parameter?.name}`}
                        className="rounded-md p-1.5 text-ink-400 hover:bg-danger/10 hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {rows.length > 0 ? (
            <p className="pt-2 text-[11px] text-ink-500 dark:text-ink-400">
              <Plus className="mr-1 inline h-3 w-3" aria-hidden />
              {rows.length} parameter{rows.length === 1 ? '' : 's'} recorded
            </p>
          ) : null}
        </section>

        <Field label="Notes" htmlFor="notes">
          <Input
            id="notes"
            placeholder="Routine morning round"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}
