import { useState } from 'react';
import { Text } from 'react-native';
import { updateUserSchema } from '@ro-wise/shared';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { TextField } from '@/components/ui/TextField';
import { userUpdated } from '@/features/auth/authSlice';
import { useCurrentUser } from '@/features/auth/hooks';
import { ApiError, zodFieldErrors } from '@/lib/errors';
import { useAppDispatch } from '@/store/hooks';
import { text } from '@/theme';
import { useUpdateUserMutation } from '../api';

/** A super administrator's own display name. Other people's names are edited from Staff. */
export function ChangeOwnName({ onDone }: { onDone: () => void }) {
  const user = useCurrentUser();
  const dispatch = useAppDispatch();
  const [update, { isLoading }] = useUpdateUserMutation();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [error, setError] = useState<string | undefined>(undefined);
  if (!user) return null;
  const me = user;

  async function save() {
    const parsed = updateUserSchema.safeParse({ fullName });
    if (!parsed.success) return setError(zodFieldErrors(parsed.error.issues).fullName);
    setError(undefined);
    try {
      const saved = await update({ id: me.id, changes: parsed.data }).unwrap();
      dispatch(userUpdated({ ...me, fullName: saved.fullName }));
      onDone();
    } catch (caught) {
      setError(ApiError.from(caught).message);
    }
  }

  return (
    <Card style={{ gap: 8 }}>
      <Text style={text.cardTitle}>Change your name</Text>
      <TextField
        testID="own-name"
        label="Full name"
        value={fullName}
        onChangeText={setFullName}
        autoCapitalize="words"
        error={error}
        hint="Shown on readings you record and in the audit log."
      />
      <Button
        title="Save name"
        loading={isLoading}
        disabled={fullName.trim() === me.fullName}
        onPress={() => void save()}
      />
      <Button title="Cancel" variant="ghost" disabled={isLoading} onPress={onDone} />
    </Card>
  );
}
