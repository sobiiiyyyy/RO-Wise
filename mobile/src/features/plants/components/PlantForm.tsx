import { useState } from 'react';
import { Text } from 'react-native';
import { createPlantSchema, FEED_SOURCES, FEED_SOURCE_LABELS, type Plant } from '@ro-wise/shared';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Feedback';
import { Chips } from '@/components/ui/Segmented';
import { TextField } from '@/components/ui/TextField';
import { ApiError } from '@/lib/errors';
import { text } from '@/theme';
import { useCreatePlantMutation, useUpdatePlantMutation } from '../api';

export function PlantForm({ plant }: { plant?: Plant }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [location, setLocation] = useState('');
  const [feedSource, setFeedSource] = useState<Plant['feedSource']>('groundwater');
  const [error, setError] = useState('');
  const [create, creating] = useCreatePlantMutation();
  const [update, updating] = useUpdatePlantMutation();
  const busy = creating.isLoading || updating.isLoading;

  function edit() {
    setName(plant?.name ?? '');
    setCode(plant?.code ?? '');
    setLocation(plant?.location ?? '');
    setFeedSource(plant?.feedSource ?? 'groundwater');
    setError('');
    setOpen(true);
  }
  async function save() {
    const parsed = createPlantSchema.safeParse({ name, code, location, feedSource });
    if (!parsed.success)
      return setError(parsed.error.issues[0]?.message ?? 'Check the plant details.');
    try {
      if (plant) await update({ id: plant.id, changes: parsed.data }).unwrap();
      else await create(parsed.data).unwrap();
      setOpen(false);
    } catch (caught) {
      setError(ApiError.from(caught).message);
    }
  }
  if (!open)
    return (
      <Button title={plant ? 'Edit plant details' : 'Add plant'} variant="outline" onPress={edit} />
    );
  return (
    <Card style={{ gap: 8 }}>
      <Text style={text.cardTitle}>{plant ? 'Edit plant' : 'New plant'}</Text>
      <TextField label="Plant name" value={name} onChangeText={setName} />
      <TextField
        label="Plant code"
        autoCapitalize="characters"
        value={code}
        onChangeText={setCode}
      />
      <TextField label="Location" value={location} onChangeText={setLocation} />
      <Text style={text.label}>Feed source</Text>
      <Chips
        value={feedSource}
        onChange={setFeedSource}
        options={FEED_SOURCES.map((value) => ({ value, label: FEED_SOURCE_LABELS[value] }))}
      />
      {!!error && <Alert tone="danger">{error}</Alert>}
      <Button title="Save plant" loading={busy} onPress={save} />
      <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
    </Card>
  );
}
