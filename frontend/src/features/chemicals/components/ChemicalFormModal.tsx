import { useEffect } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import {
  CHEMICAL_CATEGORIES,
  CHEMICAL_CATEGORY_LABELS,
  createChemicalSchema,
  type Chemical,
  type CreateChemicalInput,
} from '@ro-wise/shared';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ApiError } from '@/lib/errors';
import { useCreateChemicalMutation, useUpdateChemicalMutation } from '../api';

interface ChemicalFormModalProps {
  open: boolean;
  chemical?: Chemical | undefined;
  onClose: () => void;
}

const EMPTY: Partial<CreateChemicalInput> = { code: '', name: '', category: 'antiscalant', manufacturer: '' };

/** Create/edit a chemical product in the master data. */
export function ChemicalFormModal({ open, chemical, onClose }: ChemicalFormModalProps) {
  const [createChemical, createState] = useCreateChemicalMutation();
  const [updateChemical, updateState] = useUpdateChemicalMutation();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<CreateChemicalInput>({
    resolver: zodResolver(createChemicalSchema) as unknown as Resolver<CreateChemicalInput>,
    defaultValues: EMPTY,
  });

  useEffect(() => {
    if (!open) return;
    reset(
      chemical
        ? {
            code: chemical.code,
            name: chemical.name,
            category: chemical.category,
            manufacturer: chemical.manufacturer ?? '',
            productStrengthPct: chemical.productStrengthPct,
            densityKgL: chemical.densityKgL,
            ...(chemical.doseMinMgL !== null ? { doseMinMgL: chemical.doseMinMgL } : {}),
            ...(chemical.doseMaxMgL !== null ? { doseMaxMgL: chemical.doseMaxMgL } : {}),
            hazardClass: chemical.hazardClass ?? '',
            notes: chemical.notes ?? '',
          }
        : EMPTY
    );
  }, [open, chemical, reset]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      if (chemical) {
        await updateChemical({ id: chemical.id, changes: values }).unwrap();
        toast.success('Chemical updated');
      } else {
        await createChemical(values).unwrap();
        toast.success('Chemical added');
      }
      onClose();
    } catch (error) {
      const apiError = ApiError.from(error);
      if (apiError.code === 'CONFLICT') setError('code', { message: apiError.message });
      else toast.error(apiError.message);
    }
  });

  const busy = createState.isLoading || updateState.isLoading || isSubmitting;

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="lg"
      title={chemical ? `Edit ${chemical.name}` : 'New chemical'}
      description="Strength and density come from the supplier's data sheet; they drive every dosing calculation."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button form="chemical-form" type="submit" loading={busy}>
            {chemical ? 'Save changes' : 'Add chemical'}
          </Button>
        </>
      }
    >
      <form id="chemical-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="Product code" htmlFor="code" required error={errors.code?.message}>
          <Input id="code" placeholder="AS-PBTC" invalid={Boolean(errors.code)} {...register('code')} />
        </Field>
        <Field label="Category" htmlFor="category" required error={errors.category?.message}>
          <Select id="category" {...register('category')}>
            {CHEMICAL_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CHEMICAL_CATEGORY_LABELS[category]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Product name" htmlFor="name" required error={errors.name?.message} className="sm:col-span-2">
          <Input id="name" invalid={Boolean(errors.name)} {...register('name')} />
        </Field>
        <Field label="Manufacturer" htmlFor="manufacturer" error={errors.manufacturer?.message}>
          <Input id="manufacturer" {...register('manufacturer')} />
        </Field>
        <Field label="Hazard class" htmlFor="hazardClass" error={errors.hazardClass?.message}>
          <Input id="hazardClass" placeholder="Corrosive (8)" {...register('hazardClass')} />
        </Field>
        <Field label="Strength (% w/w active)" htmlFor="productStrengthPct" required error={errors.productStrengthPct?.message}>
          <Input id="productStrengthPct" type="number" step="any" invalid={Boolean(errors.productStrengthPct)} {...register('productStrengthPct')} />
        </Field>
        <Field label="Density (kg/L)" htmlFor="densityKgL" required error={errors.densityKgL?.message}>
          <Input id="densityKgL" type="number" step="any" invalid={Boolean(errors.densityKgL)} {...register('densityKgL')} />
        </Field>
        <Field label="Supplier dose min (mg/L)" htmlFor="doseMinMgL" error={errors.doseMinMgL?.message}>
          <Input id="doseMinMgL" type="number" step="any" {...register('doseMinMgL')} />
        </Field>
        <Field label="Supplier dose max (mg/L)" htmlFor="doseMaxMgL" error={errors.doseMaxMgL?.message}>
          <Input id="doseMaxMgL" type="number" step="any" {...register('doseMaxMgL')} />
        </Field>
        <Field label="Notes" htmlFor="notes" error={errors.notes?.message} className="sm:col-span-2">
          <Input id="notes" {...register('notes')} />
        </Field>
      </form>
    </Modal>
  );
}
