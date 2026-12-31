import { useState } from 'react';
import { Text } from 'react-native';
import { addStockItemSchema, STOCK_UNITS, type StockItem, type StockUnit } from '@ro-wise/shared';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Alert, ErrorState, Spinner } from '@/components/ui/Feedback';
import { Chips } from '@/components/ui/Segmented';
import { TextField } from '@/components/ui/TextField';
import { ApiError } from '@/lib/errors';
import { useDebounced } from '@/lib/useDebounced';
import { text } from '@/theme';
import { useAddStockItemMutation, useListChemicalsQuery } from '../api';

export function StockSetup({ plantId, stock }: { plantId: string; stock: StockItem[] }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState('');
  const [unit, setUnit] = useState<StockUnit>('kg');
  const [level, setLevel] = useState('0');
  const [error, setError] = useState('');
  const catalog = useListChemicalsQuery({ search: useDebounced(search), page, pageSize: 15 }, { skip: !open });
  const [addItem, mutation] = useAddStockItemMutation();
  const available =
    catalog.currentData?.items.filter((c) => !stock.some((s) => s.chemical.id === c.id)) ?? [];
  function switchPage(next: number) {
    setPage(next);
    setSelected('');
  }
  async function add() {
    const parsed = addStockItemSchema.safeParse({
      chemicalId: selected,
      unit,
      reorderLevel: level,
    });
    if (!parsed.success)
      return setError(parsed.error.issues[0]?.message ?? 'Check the form values.');
    try {
      await addItem({ plantId, body: parsed.data }).unwrap();
      setSelected('');
      setLevel('0');
      setError('');
      setOpen(false);
    } catch (caught) {
      setError(ApiError.from(caught).message);
    }
  }
  if (!open) return <Button title="Add stocked chemical" onPress={() => setOpen(true)} />;
  return (
    <Card style={{ gap: 10 }}>
      <Text style={text.cardTitle}>Add stocked chemical</Text>
      <TextField
        label="Search chemical catalog"
        value={search}
        onChangeText={(value) => {
          setSearch(value);
          switchPage(1);
        }}
      />
      {catalog.isFetching ? (
        <Spinner />
      ) : catalog.isError ? (
        <ErrorState message={ApiError.from(catalog.error).message} onRetry={catalog.refetch} />
      ) : available.length ? (
        <Chips
          value={selected}
          onChange={setSelected}
          options={available.map((c) => ({ value: c.id, label: c.name }))}
        />
      ) : (
        <Text style={text.secondary}>No available products on this page.</Text>
      )}
      {page > 1 && (
        <Button title="Previous products" variant="ghost" onPress={() => switchPage(page - 1)} />
      )}
      {page < (catalog.currentData?.meta.totalPages ?? 0) && (
        <Button title="More products" variant="ghost" onPress={() => switchPage(page + 1)} />
      )}
      <Chips
        value={unit}
        onChange={setUnit}
        options={STOCK_UNITS.map((value) => ({ value, label: value }))}
      />
      <TextField
        label={`Reorder level (${unit})`}
        value={level}
        onChangeText={setLevel}
        keyboardType="decimal-pad"
      />
      {!!error && <Alert tone="danger">{error}</Alert>}
      <Button
        title="Add to inventory"
        disabled={!selected}
        loading={mutation.isLoading}
        onPress={add}
      />
      <Button
        title="Cancel"
        variant="ghost"
        disabled={mutation.isLoading}
        onPress={() => setOpen(false)}
      />
    </Card>
  );
}
