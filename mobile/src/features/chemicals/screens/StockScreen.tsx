import { useState } from 'react';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  createInventoryTransactionSchema,
  INVENTORY_TRANSACTION_LABELS,
  newTransactionId,
  type InventoryTransactionType,
  type StockItem,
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
import { formatNumber, formatShortDate } from '@/lib/format';
import { colors, fonts, text } from '@/theme';
import { useListStockQuery, useListTransactionsQuery, useRecordTransactionMutation } from '../api';
import { StockSetup } from '../components/StockSetup';

function Inventory({ plantId }: { plantId: string }) {
  const [editing, setEditing] = useState('');
  const [id, setId] = useState('');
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
      id,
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
  const items = [...(stock.currentData ?? [])].sort(
    (a, b) => (a.daysOfCover ?? Infinity) - (b.daysOfCover ?? Infinity)
  );
  if (stock.isLoading) return <Spinner label="Loading stock" />;
  if (stock.isError)
    return <ErrorState message={ApiError.from(stock.error).message} onRetry={stock.refetch} />;
  return (
    <>
      {canConfigure && <StockSetup plantId={plantId} stock={stock.currentData ?? []} />}
      {!items.length && <EmptyState title="No chemicals stocked at this plant" />}
      {items.map((item) => (
        <Card key={item.chemical.id} style={{ gap: 10 }}>
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <Text style={text.cardTitle}>{item.chemical.name}</Text>
              <Text style={text.secondary}>{item.chemical.code}</Text>
            </View>
            <Text style={[text.number, item.belowReorder && { color: colors.warning }]}>
              {formatNumber(item.balance, 1)}
              <Text style={styles.unit}> {item.unit}</Text>
            </Text>
          </View>
          <StockLevel item={item} />
          <View style={styles.meta}>
            <Text style={[text.secondary, item.belowReorder && styles.low]}>
              {item.belowReorder ? 'Reorder now. Level is' : 'Reorder at'} {formatNumber(item.reorderLevel)} {item.unit}
            </Text>
            {item.daysOfCover !== null && (
              <Text style={[text.secondary, styles.cover, item.belowReorder && styles.low]}>
                {formatNumber(item.daysOfCover, 0)} days left
              </Text>
            )}
          </View>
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
                <Button title="Save movement" loading={mutation.isLoading} onPress={post} />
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
                size="sm"
                disabled={mutation.isLoading}
                onPress={() => {
                  setEditing(item.chemical.id);
                  setId(newTransactionId());
                  setKind('receipt');
                  setQuantity('');
                  setError('');
                }}
              />
            ))}
        </Card>
      ))}
      <Text style={text.sectionTitle}>Stock history</Text>
      {history.isFetching ? (
        <Spinner />
      ) : history.isError ? (
        <ErrorState message={ApiError.from(history.error).message} onRetry={history.refetch} />
      ) : history.currentData?.items.length ? (
        <Card padded={false}>
          {history.currentData.items.map((row, index) => (
            <View key={row.id} style={[styles.entry, index > 0 && styles.entryDivider]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.entryName}>{row.chemicalName}</Text>
                <Text style={text.secondary}>
                  {INVENTORY_TRANSACTION_LABELS[row.type].split(' (')[0]}, {formatShortDate(row.occurredAt)}
                </Text>
                <Text style={text.secondary}>{row.recordedBy.fullName}</Text>
              </View>
              <Text style={[styles.entryAmount, row.quantity > 0 && { color: colors.success }]}>
                {row.quantity > 0 ? '+' : ''}
                {formatNumber(row.quantity)} {row.unit}
              </Text>
            </View>
          ))}
        </Card>
      ) : (
        <EmptyState title="No movements recorded yet" />
      )}
      {page > 1 && (
        <Button title="Newer movements" variant="outline" onPress={() => setPage(page - 1)} />
      )}
      {page < (history.currentData?.meta.totalPages ?? 0) && (
        <Button title="Older movements" variant="outline" onPress={() => setPage(page + 1)} />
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
        <PageHeader
          title="Chemical stock"
          style={{ marginBottom: 0 }}
          action={
            <Button title="Catalog" variant="outline" size="sm" onPress={() => router.push('/chemicals')} />
          }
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

/** Balance as a bar with the reorder level marked; full is 3× that level, as on the web. */
function StockLevel({ item }: { item: StockItem }) {
  const scale = Math.max(item.reorderLevel * 3, item.balance, 1);
  return (
    <View style={styles.track}>
      <View
        style={[
          styles.fill,
          { width: `${Math.min(100, (item.balance / scale) * 100)}%` },
          item.belowReorder && { backgroundColor: colors.warning },
        ]}
      />
      {item.reorderLevel > 0 && (
        <View style={[styles.marker, { left: `${Math.min(100, (item.reorderLevel / scale) * 100)}%` }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  unit: { fontFamily: fonts.medium, fontSize: 14, color: colors.ink[500], letterSpacing: 0 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.ink[100], marginTop: 4 },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.brand[500] },
  marker: { position: 'absolute', top: -4, bottom: -4, width: 2, borderRadius: 1, backgroundColor: colors.ink[700] },
  meta: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 2 },
  cover: { fontFamily: fonts.semibold, color: colors.ink[800] },
  low: { fontFamily: fonts.semibold, color: colors.warning },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  entryDivider: { borderTopWidth: 1, borderTopColor: colors.ink[100] },
  entryName: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink[900] },
  entryAmount: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink[800], fontVariant: ['tabular-nums'] },
});
