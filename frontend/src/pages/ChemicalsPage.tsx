import { useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Beaker, Package, Pencil, Plus, Scale, Search } from 'lucide-react';
import {
  CHEMICAL_CATEGORIES,
  CHEMICAL_CATEGORY_LABELS,
  INVENTORY_TRANSACTION_LABELS,
  type Chemical,
  type ChemicalCategory,
  type InventoryTransactionType,
  type StockItem,
} from '@ro-wise/shared';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card, CardHeader } from '@/components/ui/Card';
import { Tabs } from '@/components/ui/Tabs';
import { Select } from '@/components/ui/Select';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { StatusPill } from '@/components/ui/StatusPill';
import { EmptyState } from '@/components/ui/EmptyState';
import { Spinner } from '@/components/ui/Spinner';
import { Alert } from '@/components/ui/Alert';
import { Pagination } from '@/components/ui/Pagination';
import { KpiTile } from '@/components/ui/Stat';
import { useHasPermission, usePlantAccess } from '@/features/auth/hooks';
import { useListPlantsQuery } from '@/features/plants/api';
import { useConsumptionQuery, useListChemicalsQuery, useListStockQuery, useListTransactionsQuery } from '@/features/chemicals/api';
import { ConsumptionChart } from '@/components/charts/ConsumptionChart';
import { ChemicalFormModal } from '@/features/chemicals/components/ChemicalFormModal';
import { AddStockModal, TransactionModal } from '@/features/chemicals/components/StockModals';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { cn } from '@/lib/cn';

type Tab = 'inventory' | 'master';

/** Chemical master data (global) and per-plant stock (ledger-based). */
export function ChemicalsPage() {
  const [tab, setTab] = useState<Tab>('inventory');
  const canSeeInventory = useHasPermission('inventory:read');

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Chemical management"
        title="Chemicals & stock"
        description="Product master data with supplier strength and density, and a stock ledger for every plant."
      />
      <Tabs<Tab>
        label="Chemical views"
        value={canSeeInventory ? tab : 'master'}
        onChange={setTab}
        options={[
          ...(canSeeInventory ? [{ value: 'inventory' as const, label: 'Plant inventory' }] : []),
          { value: 'master', label: 'Master data' },
        ]}
      />
      {canSeeInventory && tab === 'inventory' ? <InventoryView /> : <MasterDataView />}
    </div>
  );
}

/* ═════════════════════════════ inventory ═════════════════════════════ */

function InventoryView() {
  const { data: plantsData, isLoading: plantsLoading } = useListPlantsQuery({ pageSize: 50 });
  const plants = plantsData?.items ?? [];
  const [plantId, setPlantId] = useState('');
  const activePlantId = plantId || plants[0]?.id || '';

  const { data: stock, isLoading, isError, refetch } = useListStockQuery(activePlantId, { skip: !activePlantId });
  const { data: chemicals } = useListChemicalsQuery({ pageSize: 100 });

  const canAtPlant = usePlantAccess();
  const canTransact = canAtPlant(activePlantId, 'inventory:transact');
  const canConfigure = canAtPlant(activePlantId, 'inventory:configure');

  const [ledgerChemical, setLedgerChemical] = useState('');
  const [ledgerPage, setLedgerPage] = useState(1);
  useEffect(() => setLedgerPage(1), [ledgerChemical, activePlantId]);
  const { data: ledger } = useListTransactionsQuery(
    { plantId: activePlantId, chemicalId: ledgerChemical || undefined, page: ledgerPage, pageSize: 10 },
    { skip: !activePlantId }
  );

  const { data: consumption } = useConsumptionQuery({ plantId: activePlantId, days: 30 }, { skip: !activePlantId });

  const [txOpen, setTxOpen] = useState(false);
  const [txDefaults, setTxDefaults] = useState<{ chemicalId?: string; type?: InventoryTransactionType }>({});
  const [addOpen, setAddOpen] = useState(false);

  const items = stock ?? [];
  const low = items.filter((item) => item.belowReorder).length;
  const stocked = useMemo(() => new Set(items.map((item) => item.chemical.id)), [items]);

  function openTransaction(chemicalId?: string, type?: InventoryTransactionType) {
    setTxDefaults({ chemicalId, type });
    setTxOpen(true);
  }

  if (plantsLoading) return <Spinner label="Loading plants…" />;
  if (plants.length === 0) {
    return <EmptyState title="No plant in scope" description="Inventory is kept per plant; you are not assigned to one yet." />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:w-72">
          <Select aria-label="Plant" value={activePlantId} onChange={(event) => setPlantId(event.target.value)}>
            {plants.map((plant) => (
              <option key={plant.id} value={plant.id}>
                {plant.name} · {plant.code}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex gap-2">
          {canConfigure ? (
            <Button variant="secondary" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden />
              Stock a chemical
            </Button>
          ) : null}
          {canTransact && items.length > 0 ? (
            <Button onClick={() => openTransaction()}>
              <Scale className="h-4 w-4" aria-hidden />
              Record movement
            </Button>
          ) : null}
        </div>
      </div>

      <section className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 max-sm:[&>*:last-child]:col-span-2">
        <KpiTile title="Products stocked" value={items.length} icon={<Package className="h-4 w-4" aria-hidden />} tone="neutral" />
        <KpiTile
          title="At or below reorder level"
          value={low}
          tone={low === 0 ? 'success' : 'warning'}
          icon={<ArrowDownLeft className="h-4 w-4" aria-hidden />}
          footer={<StatusPill label={low === 0 ? 'Stock healthy' : 'Reorder needed'} tone={low === 0 ? 'success' : 'warning'} />}
        />
        <KpiTile
          title="Shortest cover"
          value={(() => {
            const covers = items.map((item) => item.daysOfCover).filter((value): value is number => value !== null);
            return covers.length ? formatNumber(Math.min(...covers), 1) : '—';
          })()}
          unit="days"
          icon={<Beaker className="h-4 w-4" aria-hidden />}
          caption="At the last 30 days' consumption rate"
        />
      </section>

      {isError ? (
        <Alert tone="danger" title="Could not load stock">
          <button type="button" className="underline" onClick={() => void refetch()}>
            Retry
          </button>
        </Alert>
      ) : isLoading ? (
        <Spinner label="Loading stock…" />
      ) : items.length === 0 ? (
        <EmptyState
          title="No chemicals stocked at this plant"
          description="Add the products this plant doses to start tracking deliveries and consumption."
          action={canConfigure ? <Button size="sm" onClick={() => setAddOpen(true)}>Stock a chemical</Button> : undefined}
        />
      ) : (
        <Card flush className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table lg:min-w-[900px]">
              <thead>
                <tr>
                  <th>Chemical</th>
                  <th className="text-right">Balance</th>
                  <th className="w-56">Level</th>
                  <th className="text-right">Avg use / day</th>
                  <th className="text-right">Cover</th>
                  <th>Last delivery</th>
                  <th className="text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <StockRow key={item.chemical.id} item={item} canTransact={canTransact} onMove={openTransaction} />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {consumption && consumption.series.length > 0 ? (
        <Card>
          <CardHeader
            title="Daily consumption · last 30 days"
            description="Each product in its own unit. Hover or tap a chip to isolate one"
          />
          <ConsumptionChart data={consumption} />
        </Card>
      ) : null}

      {items.length > 0 ? (
        <Card flush className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
            <CardHeader title="Stock ledger" description="Every delivery, consumption and adjustment, newest first" className="mb-3" />
            <div className="mb-3 w-full sm:w-64">
              <Select aria-label="Filter ledger by chemical" value={ledgerChemical} onChange={(event) => setLedgerChemical(event.target.value)}>
                <option value="">All chemicals</option>
                {items.map((item) => (
                  <option key={item.chemical.id} value={item.chemical.id}>
                    {item.chemical.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="overflow-x-auto border-t border-ink-100">
            <table className="data-table lg:min-w-[820px]">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Chemical</th>
                  <th>Movement</th>
                  <th className="text-right">Quantity</th>
                  <th>Batch / supplier</th>
                  <th>Recorded by</th>
                </tr>
              </thead>
              <tbody>
                {(ledger?.items ?? []).map((entry) => (
                  <tr key={entry.id}>
                    <td className="num whitespace-nowrap text-[13px] text-ink-700">{formatDateTime(entry.occurredAt)}</td>
                    <td data-label="Chemical" className="text-[13px] font-medium text-ink-900">{entry.chemicalName}</td>
                    <td data-label="Movement">
                      <StatusPill
                        label={INVENTORY_TRANSACTION_LABELS[entry.type].split(' (')[0] ?? entry.type}
                        tone={entry.type === 'receipt' ? 'brand' : entry.type === 'consumption' ? 'neutral' : 'warning'}
                      />
                    </td>
                    <td data-label="Quantity"
                      className={cn(
                        'num text-right text-[13px] font-semibold',
                        entry.quantity > 0 ? 'text-success' : 'text-ink-800'
                      )}
                    >
                      {entry.quantity > 0 ? '+' : ''}
                      {formatNumber(entry.quantity)} {entry.unit}
                    </td>
                    <td data-label="Batch / supplier" className="text-xs text-ink-500">
                      {[entry.batchNumber, entry.supplier].filter(Boolean).join(' · ') || entry.notes || '—'}
                    </td>
                    <td data-label="Recorded by" className="text-[13px] text-ink-700">{entry.recordedBy.fullName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {ledger ? <Pagination meta={ledger.meta} onPage={setLedgerPage} noun="movements" /> : null}
        </Card>
      ) : null}

      <TransactionModal
        open={txOpen}
        plantId={activePlantId}
        items={items}
        initialChemicalId={txDefaults.chemicalId}
        initialType={txDefaults.type}
        canAdjust={canConfigure}
        onClose={() => setTxOpen(false)}
      />
      <AddStockModal
        open={addOpen}
        plantId={activePlantId}
        chemicals={chemicals?.items ?? []}
        stocked={stocked}
        onClose={() => setAddOpen(false)}
      />
    </div>
  );
}

function StockRow({
  item,
  canTransact,
  onMove,
}: {
  item: StockItem;
  canTransact: boolean;
  onMove: (chemicalId: string, type: InventoryTransactionType) => void;
}) {
  // Gauge scale: full bar = 3× the reorder level (or the balance when no level is set).
  const scale = Math.max(item.reorderLevel * 3, item.balance, 1);
  const fill = Math.min(100, (item.balance / scale) * 100);
  const marker = item.reorderLevel > 0 ? Math.min(100, (item.reorderLevel / scale) * 100) : null;

  return (
    <tr>
      <td>
        <p className="text-[13px] font-semibold text-ink-900">{item.chemical.name}</p>
        <p className="text-[11px] text-ink-500">
          {item.chemical.code} · {CHEMICAL_CATEGORY_LABELS[item.chemical.category]}
        </p>
      </td>
      <td data-label="Balance" className="num text-right">
        <span className={cn('text-[15px] font-semibold', item.belowReorder ? 'text-warning' : 'text-ink-900')}>
          {formatNumber(item.balance, 1)}
        </span>
        <span className="ml-1 text-xs text-ink-500">{item.unit}</span>
      </td>
      <td data-label="Level">
        <div className="relative h-2 rounded-full bg-ink-100" aria-hidden>
          <div
            className={cn(
              'h-full rounded-full bg-gradient-to-r transition-[width] duration-1000 ease-out',
              item.belowReorder ? 'from-warning/70 to-warning' : 'from-brand-600 to-brand-400'
            )}
            style={{ width: `${fill}%`, boxShadow: item.belowReorder ? '0 0 10px color-mix(in oklab, var(--color-warning) 50%, transparent)' : '0 0 10px color-mix(in oklab, var(--color-brand-400) 45%, transparent)' }}
          />
          {marker !== null ? (
            <span className="absolute -top-1 bottom-[-4px] w-0.5 rounded bg-ink-700" style={{ left: `${marker}%` }} />
          ) : null}
        </div>
        <p className="mt-1.5 text-[11px] sm:whitespace-nowrap text-ink-500">
          {item.belowReorder ? (
            <span className="font-medium text-warning">Reorder now</span>
          ) : (
            'OK'
          )}{' '}
          · reorder at {formatNumber(item.reorderLevel)} {item.unit}
        </p>
      </td>
      <td data-label="Avg use / day" className="num text-right text-[13px] text-ink-700">
        {item.avgDailyConsumption === null ? '—' : `${formatNumber(item.avgDailyConsumption)} ${item.unit}`}
      </td>
      <td data-label="Cover" className="num text-right text-[13px] text-ink-700">
        {item.daysOfCover === null ? '—' : `${formatNumber(item.daysOfCover, 1)} d`}
      </td>
      <td data-label="Last delivery" className="num text-[13px] text-ink-600">{item.lastReceiptAt ? formatDate(item.lastReceiptAt) : '—'}</td>
      <td>
        {canTransact ? (
          <div className="flex justify-end gap-1">
            <button
              type="button"
              onClick={() => onMove(item.chemical.id, 'receipt')}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 transition hover:bg-brand-50"
            >
              <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden />
              Receive
            </button>
            <button
              type="button"
              onClick={() => onMove(item.chemical.id, 'consumption')}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ink-600 transition hover:bg-ink-100"
            >
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
              Use
            </button>
          </div>
        ) : null}
      </td>
    </tr>
  );
}

/* ═════════════════════════════ master data ═════════════════════════════ */

function MasterDataView() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'' | ChemicalCategory>('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const { data, isLoading, isError, refetch } = useListChemicalsQuery({
    search: search || undefined,
    category: category || undefined,
    includeInactive,
    pageSize: 100,
  });
  const canManage = useHasPermission('chemical:manage');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Chemical | undefined>(undefined);

  const chemicals = data?.items ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" aria-hidden />
          <Input
            aria-label="Search chemicals"
            placeholder="Search name, code or manufacturer"
            className="pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="w-full sm:w-56">
          <Select aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value as '' | ChemicalCategory)}>
            <option value="">All categories</option>
            {CHEMICAL_CATEGORIES.map((entry) => (
              <option key={entry} value={entry}>
                {CHEMICAL_CATEGORY_LABELS[entry]}
              </option>
            ))}
          </Select>
        </div>
        <label className="flex items-center gap-2 px-1 text-xs text-ink-600">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(event) => setIncludeInactive(event.target.checked)}
            className="h-3.5 w-3.5 rounded border-ink-300 accent-brand-600"
          />
          Show inactive
        </label>
        {canManage ? (
          <Button
            className="ml-auto"
            onClick={() => {
              setEditing(undefined);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden />
            New chemical
          </Button>
        ) : null}
      </div>

      {isError ? (
        <Alert tone="danger" title="Could not load chemicals">
          <button type="button" className="underline" onClick={() => void refetch()}>
            Retry
          </button>
        </Alert>
      ) : isLoading ? (
        <Spinner label="Loading chemicals…" />
      ) : chemicals.length === 0 ? (
        <EmptyState title="No chemicals found" description="Add the products your plants dose, with their supplier data." />
      ) : (
        <Card flush className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table lg:min-w-[900px]">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th className="text-right">Strength</th>
                  <th className="text-right">Density</th>
                  <th className="text-right">Supplier dose</th>
                  <th>Hazard</th>
                  <th>Status</th>
                  <th className="text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {chemicals.map((chemical) => (
                  <tr key={chemical.id} className={cn(!chemical.isActive && 'opacity-60')}>
                    <td>
                      <p className="text-[13px] font-semibold text-ink-900">{chemical.name}</p>
                      <p className="text-[11px] text-ink-500">
                        {chemical.code}
                        {chemical.manufacturer ? ` · ${chemical.manufacturer}` : ''}
                      </p>
                    </td>
                    <td data-label="Category" className="text-[13px] text-ink-700">{CHEMICAL_CATEGORY_LABELS[chemical.category]}</td>
                    <td data-label="Strength" className="num text-right text-[13px] text-ink-700">{formatNumber(chemical.productStrengthPct)} %</td>
                    <td data-label="Density" className="num text-right text-[13px] text-ink-700">{formatNumber(chemical.densityKgL, 3)} kg/L</td>
                    <td data-label="Supplier dose" className="num text-right text-[13px] text-ink-700">
                      {chemical.doseMinMgL !== null || chemical.doseMaxMgL !== null
                        ? `${chemical.doseMinMgL ?? '?'}–${chemical.doseMaxMgL ?? '?'} mg/L`
                        : '—'}
                    </td>
                    <td data-label="Hazard" className="text-xs text-ink-500">{chemical.hazardClass ?? '—'}</td>
                    <td data-label="Status">
                      <StatusPill label={chemical.isActive ? 'Active' : 'Inactive'} tone={chemical.isActive ? 'success' : 'neutral'} />
                    </td>
                    <td className="text-right">
                      {canManage ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(chemical);
                            setFormOpen(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand-700 transition hover:bg-brand-50"
                        >
                          <Pencil className="h-3 w-3" aria-hidden />
                          Edit
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <ChemicalFormModal
        open={formOpen}
        chemical={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(undefined);
        }}
      />
    </div>
  );
}
