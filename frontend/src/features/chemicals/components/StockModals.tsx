import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  INVENTORY_TRANSACTION_LABELS,
  INVENTORY_TRANSACTION_TYPES,
  STOCK_UNITS,
  newTransactionId,
  type Chemical,
  type InventoryTransactionType,
  type StockItem,
  type StockUnit,
} from '@ro-wise/shared';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { NumberField } from '@/components/ui/NumberField';
import { Alert } from '@/components/ui/Alert';
import { ApiError, fieldErrorsFrom } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { useAddStockItemMutation, useRecordTransactionMutation } from '../api';

/* ── record a receipt / consumption / adjustment ─────────────────────────── */

interface TransactionModalProps {
  open: boolean;
  plantId: string;
  items: StockItem[];
  initialChemicalId?: string | undefined;
  initialType?: InventoryTransactionType | undefined;
  canAdjust: boolean;
  onClose: () => void;
}

export function TransactionModal({
  open,
  plantId,
  items,
  initialChemicalId,
  initialType = 'consumption',
  canAdjust,
  onClose,
}: TransactionModalProps) {
  const [record, { isLoading }] = useRecordTransactionMutation();
  const [id, setId] = useState('');
  const [chemicalId, setChemicalId] = useState('');
  const [type, setType] = useState<InventoryTransactionType>('consumption');
  const [quantity, setQuantity] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [supplier, setSupplier] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  // Only on opening. A failed save reloads the stock, and starting again then would wipe the form
  // and its id, so pressing Record once more could post the same movement twice.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    setId(newTransactionId());
    setChemicalId(initialChemicalId ?? items[0]?.chemical.id ?? '');
    setType(initialType);
    setQuantity('');
    setBatchNumber('');
    setSupplier('');
    setUnitCost('');
    setNotes('');
    setErrors({});
    setFormError(null);
  }

  const item = items.find((entry) => entry.chemical.id === chemicalId);
  const types = INVENTORY_TRANSACTION_TYPES.filter((entry) => entry !== 'adjustment' || canAdjust);

  async function submit() {
    setErrors({});
    setFormError(null);
    try {
      await record({
        plantId,
        body: {
          id,
          chemicalId,
          type,
          quantity: Number(quantity),
          ...(batchNumber ? { batchNumber } : {}),
          ...(supplier ? { supplier } : {}),
          ...(unitCost ? { unitCost: Number(unitCost) } : {}),
          ...(notes ? { notes } : {}),
        },
      }).unwrap();
      toast.success(`${INVENTORY_TRANSACTION_LABELS[type]} recorded`);
      onClose();
    } catch (error) {
      setErrors(fieldErrorsFrom(error));
      setFormError(ApiError.from(error).message);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record stock movement"
      description="Movements are appended to the ledger; the balance is always the sum of the ledger."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={isLoading} disabled={!chemicalId || !quantity}>
            Record
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Chemical" htmlFor="tx-chemical" className="sm:col-span-2" error={errors.chemicalId}>
          <Select id="tx-chemical" value={chemicalId} onChange={(event) => setChemicalId(event.target.value)}>
            {items.map((entry) => (
              <option key={entry.chemical.id} value={entry.chemical.id}>
                {entry.chemical.name} — {formatNumber(entry.balance)} {entry.unit} in stock
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Movement" htmlFor="tx-type">
          <Select id="tx-type" value={type} onChange={(event) => setType(event.target.value as InventoryTransactionType)}>
            {types.map((entry) => (
              <option key={entry} value={entry}>
                {INVENTORY_TRANSACTION_LABELS[entry]}
              </option>
            ))}
          </Select>
        </Field>
        <NumberField
          id="tx-quantity"
          label="Quantity"
          unit={item?.unit}
          required
          value={quantity}
          onChange={setQuantity}
          error={errors.quantity}
          hint={type === 'adjustment' ? 'Negative to reduce stock' : undefined}
        />
        {type === 'receipt' ? (
          <>
            <Field label="Batch number" htmlFor="tx-batch">
              <Input id="tx-batch" value={batchNumber} onChange={(event) => setBatchNumber(event.target.value)} />
            </Field>
            <Field label="Supplier" htmlFor="tx-supplier">
              <Input id="tx-supplier" value={supplier} onChange={(event) => setSupplier(event.target.value)} />
            </Field>
            <NumberField id="tx-cost" label="Unit cost" unit={item ? `per ${item.unit}` : undefined} value={unitCost} onChange={setUnitCost} error={errors.unitCost} />
          </>
        ) : null}
        <Field label="Notes" htmlFor="tx-notes" className="sm:col-span-2">
          <Input id="tx-notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
      </div>
      {formError ? (
        <Alert tone="danger" title="Not recorded" className="mt-4">
          {formError}
        </Alert>
      ) : null}
    </Modal>
  );
}

/* ── start stocking a chemical at a plant ───────────────────────────────── */

interface AddStockModalProps {
  open: boolean;
  plantId: string;
  chemicals: Chemical[];
  stocked: Set<string>;
  onClose: () => void;
}

export function AddStockModal({ open, plantId, chemicals, stocked, onClose }: AddStockModalProps) {
  const [add, { isLoading }] = useAddStockItemMutation();
  const available = chemicals.filter((chemical) => chemical.isActive && !stocked.has(chemical.id));
  const [chemicalId, setChemicalId] = useState('');
  const [unit, setUnit] = useState<StockUnit>('kg');
  const [reorderLevel, setReorderLevel] = useState('0');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setChemicalId(available[0]?.id ?? '');
    setUnit('kg');
    setReorderLevel('0');
    setFormError(null);
  }, [open]); // seeded once per opening, not on every list refresh

  async function submit() {
    setFormError(null);
    try {
      await add({ plantId, body: { chemicalId, unit, reorderLevel: Number(reorderLevel) } }).unwrap();
      toast.success('Chemical added to plant stock');
      onClose();
    } catch (error) {
      setFormError(ApiError.from(error).message);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Stock a chemical at this plant"
      description="Choose the product, the unit you count it in, and when to reorder."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={isLoading} disabled={!chemicalId}>
            Add to stock
          </Button>
        </>
      }
    >
      {available.length === 0 ? (
        <Alert tone="info">Every active chemical in the master data is already stocked here.</Alert>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Chemical" htmlFor="add-chemical" className="sm:col-span-2">
            <Select id="add-chemical" value={chemicalId} onChange={(event) => setChemicalId(event.target.value)}>
              {available.map((chemical) => (
                <option key={chemical.id} value={chemical.id}>
                  {chemical.name} ({chemical.code})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Counted in" htmlFor="add-unit">
            <Select id="add-unit" value={unit} onChange={(event) => setUnit(event.target.value as StockUnit)}>
              {STOCK_UNITS.map((entry) => (
                <option key={entry} value={entry}>
                  {entry}
                </option>
              ))}
            </Select>
          </Field>
          <NumberField id="add-reorder" label="Reorder level" unit={unit} value={reorderLevel} onChange={setReorderLevel} />
        </div>
      )}
      {formError ? (
        <Alert tone="danger" title="Not added" className="mt-4">
          {formError}
        </Alert>
      ) : null}
    </Modal>
  );
}
