import { useEffect } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import {
  createPlantSchema,
  FEED_SOURCE_LABELS,
  FEED_SOURCES,
  type CreatePlantInput,
  type Plant,
} from '@ro-wise/shared';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Alert } from '@/components/ui/Alert';
import { ApiError } from '@/lib/errors';
import { useCreatePlantMutation, useUpdatePlantMutation } from '../api';

interface PlantFormModalProps {
  open: boolean;
  plant?: Plant | undefined;
  onClose: () => void;
}

const EMPTY: Partial<CreatePlantInput> = {
  code: '',
  name: '',
  location: '',
  feedSource: 'groundwater',
};

/** Create/edit form. One component for both keeps the field layout identical. */
export function PlantFormModal({ open, plant, onClose }: PlantFormModalProps) {
  const isEdit = Boolean(plant);
  const [createPlant, createState] = useCreatePlantMutation();
  const [updatePlant, updateState] = useUpdatePlantMutation();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CreatePlantInput>({
    // Zod's input type differs from its output here because the numeric fields use
    // `z.coerce.number()` — the form stores strings, the parsed result stores numbers.
    // The cast keeps the component typed against the *output* shape.
    resolver: zodResolver(createPlantSchema) as unknown as Resolver<CreatePlantInput>,
    defaultValues: EMPTY,
  });

  // Re-seed the form whenever a different plant is opened.
  useEffect(() => {
    if (!open) return;
    reset(
      plant
        ? {
            code: plant.code,
            name: plant.name,
            location: plant.location ?? '',
            feedSource: plant.feedSource,
            ...(plant.designCapacityM3h !== null ? { designCapacityM3h: plant.designCapacityM3h } : {}),
            ...(plant.designRecoveryPct !== null ? { designRecoveryPct: plant.designRecoveryPct } : {}),
            ...(plant.designPressureBar !== null ? { designPressureBar: plant.designPressureBar } : {}),
            ...(plant.stages !== null ? { stages: plant.stages } : {}),
            ...(plant.vesselsTotal !== null ? { vesselsTotal: plant.vesselsTotal } : {}),
            ...(plant.membranesPerVessel !== null
              ? { membranesPerVessel: plant.membranesPerVessel }
              : {}),
            ...(plant.membraneModel ? { membraneModel: plant.membraneModel } : {}),
            ...(plant.notes ? { notes: plant.notes } : {}),
          }
        : EMPTY
    );
  }, [open, plant, reset]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      if (plant) {
        await updatePlant({ id: plant.id, changes: values }).unwrap();
        toast.success('Plant updated');
      } else {
        await createPlant(values).unwrap();
        toast.success('Plant created');
      }
      onClose();
    } catch (error) {
      const apiError = ApiError.from(error);
      if (apiError.code === 'CONFLICT') {
        setError('code', { message: apiError.message });
      } else {
        toast.error(apiError.message);
      }
    }
  });

  const busy = createState.isLoading || updateState.isLoading || isSubmitting;

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="lg"
      title={isEdit ? `Edit ${plant?.name}` : 'New plant'}
      description="Design values are the baseline every performance calculation is compared against."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button form="plant-form" type="submit" loading={busy}>
            {isEdit ? 'Save changes' : 'Create plant'}
          </Button>
        </>
      }
    >
      <form id="plant-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {Object.keys(errors).length > 0 ? (
          <Alert tone="danger" title="Check the highlighted fields">
            Some values are missing or outside a plausible range.
          </Alert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plant code" htmlFor="code" required error={errors.code?.message}>
            <Input id="code" placeholder="RW-KHI-01" invalid={Boolean(errors.code)} {...register('code')} />
          </Field>

          <Field label="Name" htmlFor="name" required error={errors.name?.message}>
            <Input id="name" placeholder="Karachi Industrial RO-1" invalid={Boolean(errors.name)} {...register('name')} />
          </Field>

          <Field label="Location" htmlFor="location" error={errors.location?.message}>
            <Input id="location" placeholder="Korangi, Karachi" {...register('location')} />
          </Field>

          <Field label="Feed water source" htmlFor="feedSource" required>
            <Select id="feedSource" {...register('feedSource')}>
              {FEED_SOURCES.map((source) => (
                <option key={source} value={source}>
                  {FEED_SOURCE_LABELS[source]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <fieldset className="space-y-4 rounded-xl border border-ink-200 p-4 dark:border-ink-700">
          <legend className="px-1 text-xs font-medium text-ink-600 dark:text-ink-300">
            Design envelope
          </legend>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Capacity (m³/h)" htmlFor="designCapacityM3h" error={errors.designCapacityM3h?.message}>
              <Input id="designCapacityM3h" type="number" step="0.01" {...register('designCapacityM3h')} />
            </Field>

            <Field label="Recovery (%)" htmlFor="designRecoveryPct" error={errors.designRecoveryPct?.message}>
              <Input id="designRecoveryPct" type="number" step="0.01" {...register('designRecoveryPct')} />
            </Field>

            <Field label="Pressure (bar)" htmlFor="designPressureBar" error={errors.designPressureBar?.message}>
              <Input id="designPressureBar" type="number" step="0.01" {...register('designPressureBar')} />
            </Field>
          </div>
        </fieldset>

        <fieldset className="space-y-4 rounded-xl border border-ink-200 p-4 dark:border-ink-700">
          <legend className="px-1 text-xs font-medium text-ink-600 dark:text-ink-300">Train</legend>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Stages" htmlFor="stages" error={errors.stages?.message}>
              <Input id="stages" type="number" min="1" max="4" {...register('stages')} />
            </Field>

            <Field label="Vessels" htmlFor="vesselsTotal" error={errors.vesselsTotal?.message}>
              <Input id="vesselsTotal" type="number" {...register('vesselsTotal')} />
            </Field>

            <Field label="Membranes / vessel" htmlFor="membranesPerVessel" error={errors.membranesPerVessel?.message}>
              <Input id="membranesPerVessel" type="number" {...register('membranesPerVessel')} />
            </Field>
          </div>

          <Field label="Membrane model" htmlFor="membraneModel" error={errors.membraneModel?.message}>
            <Input id="membraneModel" placeholder="FILMTEC BW30-400" {...register('membraneModel')} />
          </Field>
        </fieldset>

        <Field label="Notes" htmlFor="notes" error={errors.notes?.message}>
          <Input id="notes" placeholder="Commissioned 2025, two-pass upgrade planned" {...register('notes')} />
        </Field>
      </form>
    </Modal>
  );
}
