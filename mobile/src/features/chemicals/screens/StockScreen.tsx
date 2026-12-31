import { useState } from 'react';
import { useRouter } from 'expo-router';
import { ScrollView, Text } from 'react-native';
import {
  createInventoryTransactionSchema,
  INVENTORY_TRANSACTION_LABELS,
  type InventoryTransactionType,
} from '@ro-wise/shared';
import { PlantSwitcher } from '@/components/layout/PlantSwitcher';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Alert, EmptyState, ErrorState, Spinner } from '@/components/ui/Feedback';
import { PageHeader } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { Chips } from '@/components/ui/Segmented';
import { TextField } from '@/components/ui/TextField';
import { usePlantPermission } from '@/features/auth/hooks';
import { usePlantContext } from '@/features/plants/hooks';
import { ApiError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { text } from '@/theme';
import { useListStockQuery, useListTransactionsQuery, useRecordTransactionMutation } from '../api';
import { StockSetup } from '../components/StockSetup';

function Inventory({ plantId }: { plantId: string }) {
  const [editing, setEditing] = useState('');
  const [kind, setKind] = useState<InventoryTransactionType>('receipt');
  const [quantity, setQuantity] = useState('');
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const stock = useListStockQuery(plantId);
  const history = useListTransactionsQuery({ plantId, page, pageSize: 10 });
  const [record, mutation] = useRecordTransactionMutation();
  const canPost = usePlantPermission(plantId, 'inventory:transact');
  const canConfigure = usePlantPermission(plantId, 'inventory:configure');
  const types: InventoryTransactionType[] = canConfigure
    ? ['receipt', 'consumption', 'adjustment']
    : ['receipt', 'consumption'];

  async function post() {
    const result = createInventoryTransactionSchema.safeParse({
      type: kind,
      chemicalId: editing,
      quantity,
    });
    if (!result.success)
      return setError(result.error.issues[0]?.message ?? 'Check the form values.');
    try {
      await record({ plantId, body: result.data }).unwrap();
      setEditing('');
      setPage(1);
    } catch (caught) {
      setError(ApiError.from(caught).message);
    }
  }
  if (stock.isLoading) return <Spinner label="Loading stock" />;
  if (stock.isError)
    return <ErrorState message={ApiError.from(stock.error).message} onRetry={stock.refetch} />;
  return (
    <>
      {canConfigure && <StockSetup plantId={plantId} stock={stock.currentData ?? []} />}
      {!stock.currentData?.length && <EmptyState title="No chemicals stocked at this plant" />}
      {stock.currentData?.map((item) => (
        <Card key={item.chemical.id} style={{ gap: 10 }}>
          <Text style={text.label}>{item.chemical.code}</Text>
          <Text style={text.cardTitle}>{item.chemical.name}</Text>
          <Text style={text.number}>
            {item.balance} {item.unit}
          </Text>
          <Text style={text.secondary}>
            Reorder at {item.reorderLevel} {item.unit}
          </Text>
          {item.belowReorder && <Alert tone="warning">Stock has reached the reorder level.</Alert>}
          {canPost &&
            (editing === item.chemical.id ? (
              <>
                <Chips
                  value={kind}
                  onChange={setKind}
                  options={types.map((value) => ({
                    value,
                    label: INVENTORY_TRANSACTION_LABELS[value],
                  }))}
                />
                <TextField
                  label={`Quantity (${item.unit})`}
                  keyboardType="numeric"
                  value={quantity}
                  onChangeText={setQuantity}
                />
                {!!error && <Alert tone="danger">{error}</Alert>}
                <Button title="Post transaction" loading={mutation.isLoading} onPress={post} />
                <Button
                  title="Cancel"
                  variant="ghost"
                  disabled={mutation.isLoading}
                  onPress={() => setEditing('')}
                />
              </>
            ) : (
              <Button
                title="Record movement"
                variant="outline"
                disabled={mutation.isLoading}
                onPress={() => {
                  setEditing(item.chemical.id);
                  setKind('receipt');
                  setQuantity('');
                  setError('');
                }}
              />
            ))}
        </Card>
      ))}
      <Text style={text.sectionTitle}>Transaction history</Text>
      {history.isFetching ? (
        <Spinner />
      ) : history.isError ? (
        <ErrorState message={ApiError.from(history.error).message} onRetry={history.refetch} />
      ) : history.currentData?.items.length ? (
        history.currentData.items.map((row) => (
          <Card key={row.id}>
            <Text style={text.cardTitle}>{row.chemicalName}</Text>
            <Text style={text.body}>
              {INVENTORY_TRANSACTION_LABELS[row.type]} · {row.quantity} {row.unit}
            </Text>
            <Text style={text.secondary}>
              {formatDateTime(row.occurredAt)} · {row.recordedBy.fullName}
            </Text>
          </Card>
        ))
      ) : (
        <EmptyState title="No transactions recorded" />
      )}
      {page > 1 && (
        <Button title="Previous transactions" variant="outline" onPress={() => setPage(page - 1)} />
      )}
      {page < (history.currentData?.meta.totalPages ?? 0) && (
        <Button title="More transactions" variant="outline" onPress={() => setPage(page + 1)} />
      )}
    </>
  );
}

export function StockScreen() {
  const plant = usePlantContext();
  const router = useRouter();
  return (
    <Screen>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 16 }}
      >
        <PageHeader title="Chemical stock" eyebrow="Inventory" />
        <Button
          title="Chemical catalog"
          variant="outline"
          onPress={() => router.push('/chemicals')}
        />
        <PlantSwitcher
          plants={plant.plants}
          selected={plant.selected}
          onSelect={plant.selectPlant}
        />
        {plant.isLoading ? (
          <Spinner />
        ) : plant.isError ? (
          <ErrorState message="Could not load plants." onRetry={plant.refetch} />
        ) : plant.selected ? (
          <Inventory key={plant.selected.id} plantId={plant.selected.id} />
        ) : (
          <EmptyState title="No plant assigned" />
        )}
      </ScrollView>
    </Screen>
  );
}
