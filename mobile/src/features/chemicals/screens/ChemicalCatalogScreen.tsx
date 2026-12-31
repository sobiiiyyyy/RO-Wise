import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import {
  CHEMICAL_CATEGORIES,
  CHEMICAL_CATEGORY_LABELS,
  createChemicalSchema,
  type Chemical,
  type ChemicalCategory,
} from '@ro-wise/shared';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Alert, EmptyState, ErrorState, Spinner } from '@/components/ui/Feedback';
import { ScreenHeader } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { Chips } from '@/components/ui/Segmented';
import { TextField } from '@/components/ui/TextField';
import { useHasPermission } from '@/features/auth/hooks';
import { ApiError } from '@/lib/errors';
import { useDebounced } from '@/lib/useDebounced';
import { text } from '@/theme';
import {
  useListChemicalsQuery,
  useCreateChemicalMutation,
  useUpdateChemicalMutation,
} from '../api';

function ProductForm({ chemical, close }: { chemical?: Chemical; close: () => void }) {
  const [name, setName] = useState(chemical?.name ?? '');
  const [code, setCode] = useState(chemical?.code ?? '');
  const [category, setCategory] = useState<ChemicalCategory>(chemical?.category ?? 'other');
  const [strength, setStrength] = useState(chemical?.productStrengthPct.toString() ?? '');
  const [density, setDensity] = useState(chemical?.densityKgL.toString() ?? '');
  const [error, setError] = useState('');
  const [create, creating] = useCreateChemicalMutation();
  const [update, updating] = useUpdateChemicalMutation();
  const busy = creating.isLoading || updating.isLoading;
  async function save() {
    const parsed = createChemicalSchema.safeParse({
      name,
      code,
      category,
      productStrengthPct: strength,
      densityKgL: density,
    });
    if (!parsed.success)
      return setError(parsed.error.issues[0]?.message ?? 'Check the product details.');
    try {
      if (chemical) await update({ id: chemical.id, changes: parsed.data }).unwrap();
      else await create(parsed.data).unwrap();
      close();
    } catch (caught) {
      setError(ApiError.from(caught).message);
    }
  }
  return (
    <Card style={{ gap: 8 }}>
      <Text style={text.cardTitle}>{chemical ? 'Edit product' : 'New product'}</Text>
      <TextField label="Product name" value={name} onChangeText={setName} />
      <TextField
        label="Product code"
        value={code}
        onChangeText={setCode}
        autoCapitalize="characters"
      />
      <Text style={text.label}>Category</Text>
      <Chips
        value={category}
        onChange={setCategory}
        options={CHEMICAL_CATEGORIES.map((value) => ({
          value,
          label: CHEMICAL_CATEGORY_LABELS[value],
        }))}
      />
      <TextField
        label="Product strength (%)"
        value={strength}
        onChangeText={setStrength}
        keyboardType="decimal-pad"
      />
      <TextField
        label="Density (kg/L)"
        value={density}
        onChangeText={setDensity}
        keyboardType="decimal-pad"
      />
      {!!error && <Alert tone="danger">{error}</Alert>}
      <Button title="Save product" onPress={save} loading={busy} />
      <Button title="Cancel" variant="ghost" disabled={busy} onPress={close} />
    </Card>
  );
}

export function ChemicalCatalogScreen() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Chemical | 'new' | null>(null);
  const canManage = useHasPermission('chemical:manage');
  const catalog = useListChemicalsQuery({ search: useDebounced(search), page, pageSize: 15 });
  return (
    <Screen>
      <ScreenHeader title="Chemical catalog" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 14 }}
      >
        {editing && canManage ? (
          <ProductForm
            key={editing === 'new' ? 'new' : editing.id}
            chemical={editing === 'new' ? undefined : editing}
            close={() => setEditing(null)}
          />
        ) : (
          <>
            {canManage && <Button title="New product" onPress={() => setEditing('new')} />}
            <TextField
              label="Search products"
              value={search}
              onChangeText={(value) => {
                setSearch(value);
                setPage(1);
              }}
            />
            {catalog.isFetching ? (
              <Spinner />
            ) : catalog.isError ? (
              <ErrorState
                message={ApiError.from(catalog.error).message}
                onRetry={catalog.refetch}
              />
            ) : !catalog.currentData?.items.length ? (
              <EmptyState
                title={search ? 'No matching products' : 'No products yet'}
                action={
                  search ? (
                    <Button title="Clear search" variant="outline" onPress={() => setSearch('')} />
                  ) : undefined
                }
              />
            ) : (
              catalog.currentData.items.map((c) => (
                <Card key={c.id} style={{ gap: 6 }}>
                  <Text style={text.label}>
                    {c.code} · {CHEMICAL_CATEGORY_LABELS[c.category]}
                  </Text>
                  <Text style={text.cardTitle}>{c.name}</Text>
                  <Text style={text.body}>
                    Strength {c.productStrengthPct}% · Density {c.densityKgL} kg/L
                  </Text>
                  {c.manufacturer && <Text style={text.secondary}>{c.manufacturer}</Text>}
                  {canManage && (
                    <Button title="Edit product" variant="outline" onPress={() => setEditing(c)} />
                  )}
                </Card>
              ))
            )}
            {page > 1 && (
              <Button
                title="Previous products"
                variant="outline"
                onPress={() => setPage(page - 1)}
              />
            )}
            {page < (catalog.currentData?.meta.totalPages ?? 0) && (
              <Button title="More products" variant="outline" onPress={() => setPage(page + 1)} />
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
