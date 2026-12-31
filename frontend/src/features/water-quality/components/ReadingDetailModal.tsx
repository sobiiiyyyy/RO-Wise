import { useState } from 'react';
import { toast } from 'sonner';
import { SAMPLE_POINT_LABELS, unitLabel, type ReadingDetail, type ReadingStatus } from '@ro-wise/shared';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { StatusPill } from '@/components/ui/StatusPill';
import { Alert } from '@/components/ui/Alert';
import { useAppSelector } from '@/app/hooks';
import { usePlantAccess } from '@/features/auth/hooks';
import { ApiError } from '@/lib/errors';
import { useGetReadingQuery, useUpdateReadingMutation, useVoidReadingMutation } from '../api';

const STATUS_TONE: Record<ReadingStatus, 'warning' | 'success' | 'neutral'> = {
  draft: 'warning',
  final: 'success',
  void: 'neutral',
};

interface ReadingDetailModalProps {
  readingId: string | undefined;
  onClose: () => void;
}

/** Full record view, plus the only legal correction path: void with a reason. */
export function ReadingDetailModal({ readingId, onClose }: ReadingDetailModalProps) {
  const { data: reading, isLoading } = useGetReadingQuery(readingId ?? '', {
    skip: !readingId,
  });
  const [voidReading, { isLoading: voiding }] = useVoidReadingMutation();

  const [reason, setReason] = useState('');
  const [voidingOpen, setVoidingOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const user = useAppSelector(state => state.auth.user);
  const canAtPlant = usePlantAccess();
  const canVoid = canAtPlant(reading?.plantId, 'reading:void');

  async function submitVoid() {
    if (!reading) return;
    setError(null);
    try {
      await voidReading({ id: reading.id, body: { reason } }).unwrap();
      toast.success('Reading voided — the record is kept for the audit trail');
      setVoidingOpen(false);
      setReason('');
      onClose();
    } catch (submitError) {
      setError(ApiError.from(submitError).message);
    }
  }

  return (
    <Modal
      open={Boolean(readingId)}
      onClose={onClose}
      width="lg"
      title={reading ? `${SAMPLE_POINT_LABELS[reading.samplePoint]} — ${reading.plantCode}` : 'Reading'}
      description={reading ? new Date(reading.sampledAt).toLocaleString() : undefined}
      footer={
        <>
          {canVoid && reading && reading.status !== 'void' ? (
            <Button variant="danger" onClick={() => setVoidingOpen(true)}>
              Void reading
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      {isLoading || !reading ? (
        <Spinner label="Loading reading…" />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <StatusPill label={reading.status.toUpperCase()} tone={STATUS_TONE[reading.status]} />
            <span className="text-ink-500">Recorded by {reading.recordedBy.fullName}</span>
            <span className="text-ink-500">{reading.items.length} measurements</span>
          </div>

          {reading.status === 'void' ? (
            <Alert tone="danger" title="This reading was voided">
              {reading.voidReason}
            </Alert>
          ) : null}

          {reading.status === 'draft' && canAtPlant(reading.plantId, 'reading:update') && (canVoid || reading.recordedBy.id === user?.id) && <DraftEditor key={reading.id} reading={reading} />}
          {reading.notes ? (
            <p className="rounded-lg border border-ink-200 bg-brand-50/50 px-3 py-2 text-xs text-ink-600">
              {reading.notes}
            </p>
          ) : null}

          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50 text-[10px] uppercase tracking-[0.14em] text-brand-700">
                <th className="py-2 font-medium">Parameter</th>
                <th className="py-2 text-right font-medium">Value</th>
                <th className="py-2 text-right font-medium">Plausible range</th>
                <th className="py-2 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {reading.items.map((item) => (
                <tr key={item.parameterId}>
                  <td className="py-2">{item.name}</td>
                  <td className="py-2 text-right font-mono">
                    {item.value} {unitLabel(item.unit)}
                  </td>
                  <td className="py-2 text-right font-mono text-ink-500">
                    {item.minAllowed ?? '—'}–{item.maxAllowed ?? '—'}
                  </td>
                  <td className="py-2 text-right">
                    <StatusPill
                      label={item.withinRange ? 'In range' : 'Out of range'}
                      tone={item.withinRange ? 'success' : 'danger'}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {voidingOpen ? (
            <div className="space-y-2 rounded-lg border border-danger/25 bg-danger/5 p-3">
              <p className="text-xs font-semibold text-danger">Void this reading</p>
              <p className="text-[11px] text-ink-600">
                The record is kept — it is marked void so the audit trail shows what happened.
                A corrected reading is recorded separately.
              </p>
              {error ? <p className="text-[11px] text-danger">{error}</p> : null}
              <Input
                aria-label="Void reason"
                placeholder="Why is this reading being voided?"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
              <div className="flex gap-2">
                <Button size="sm" variant="danger" loading={voiding} onClick={() => void submitVoid()}>
                  Confirm void
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setVoidingOpen(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

function DraftEditor({ reading }: { reading: ReadingDetail }) {
  const [update, { isLoading }] = useUpdateReadingMutation();
  const [notes, setNotes] = useState(reading.notes ?? '');
  const [values, setValues] = useState(reading.items.map(item => String(item.value)));
  const [message, setMessage] = useState('');
  async function saveDraft(finalize: boolean) {
    const items = reading.items.map((item, index) => ({
      parameterId: item.parameterId, unit: item.unit, value: Number(values[index]),
    }));
    if (values.some(value => !value.trim()) || items.some(item => !Number.isFinite(item.value))) {
      setMessage('Enter a number for each measurement.');
      return;
    }
    try {
      await update({ id: reading.id, changes: { notes, items, ...(finalize ? { status: 'final' as const } : {}) } }).unwrap();
      setMessage('Draft saved.');
    } catch (error) {
      setMessage(ApiError.from(error).message);
    }
  }


  return <section className="space-y-2">
    {reading.items.map((item, index) => <label className="block" key={item.parameterId}>{item.name} ({unitLabel(item.unit)})
      <Input type="number" step="any" value={values[index] ?? ''} onChange={event => {
        const text = event.target.value;
        setValues(previous => previous.map((value, i) => i === index ? text : value));
      }} />
    </label>)}
    <label className="block">Draft notes<Input value={notes} maxLength={1000} onChange={e => setNotes(e.target.value)} /></label>
    {message && <p role="status">{message}</p>}
    <div className="flex gap-2">
      <Button variant="secondary" disabled={isLoading} onClick={() => void saveDraft(false)}>Save draft</Button>
      <Button disabled={isLoading} onClick={() => void saveDraft(true)}>Save as final</Button>
    </div>
  </section>;
}
