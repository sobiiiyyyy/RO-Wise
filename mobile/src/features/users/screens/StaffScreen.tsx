import { useRef, useState, type ComponentRef } from 'react';
import { ScrollView, Text } from 'react-native';
import {
  createUserSchema,
  PLANT_ROLES,
  PLANT_ROLE_LABELS,
  type IssuedCredentialsResponse,
  type ManagedUser,
  type PlantRole,
} from '@ro-wise/shared';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Alert, EmptyState, ErrorState, Spinner } from '@/components/ui/Feedback';
import { ScreenHeader } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { Chips } from '@/components/ui/Segmented';
import { TextField } from '@/components/ui/TextField';
import { useCurrentUser } from '@/features/auth/hooks';
import { StaffCard } from '../components/StaffCard';
import { usePlantContext } from '@/features/plants/hooks';
import { confirmAction } from '@/lib/confirm';
import { ApiError } from '@/lib/errors';
import { useDebounced } from '@/lib/useDebounced';
import { text } from '@/theme';
import {
  useCreateUserMutation,
  useListUsersQuery,
  useResetCredentialsMutation,
  useUpdateUserMutation,
} from '../api';

function NewAccount({
  onIssued,
  onCancel,
}: {
  onIssued: (result: IssuedCredentialsResponse) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [plantId, setPlantId] = useState('');
  const [role, setRole] = useState<PlantRole>('viewer');
  const [error, setError] = useState('');
  const [create, { isLoading }] = useCreateUserMutation();
  const plants = usePlantContext();
  async function submit() {
    const result = createUserSchema.safeParse({
      fullName: name,
      email,
      plants: plantId ? [{ plantId, role }] : [],
    });
    if (!result.success)
      return setError(result.error.issues[0]?.message ?? 'Check the form values.');
    try {
      onIssued(await create(result.data).unwrap());
    } catch (caught) {
      setError(ApiError.from(caught).message);
    }
  }
  return (
    <Card style={{ gap: 8 }}>
      <Text style={text.cardTitle}>New staff account</Text>
      <TextField label="Full name" value={name} onChangeText={setName} />
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <Text style={text.label}>Initial plant assignment</Text>
      {plants.isError && <ErrorState message="Could not load plants." onRetry={plants.refetch} />}
      <Chips
        value={plantId}
        onChange={setPlantId}
        options={[
          { value: '', label: 'Unassigned' },
          ...plants.plants.map((p) => ({ value: p.id, label: p.name })),
        ]}
      />
      {!!plantId && (
        <Chips
          value={role}
          onChange={setRole}
          options={PLANT_ROLES.map((value) => ({ value, label: PLANT_ROLE_LABELS[value] }))}
        />
      )}
      {!!error && <Alert tone="danger">{error}</Alert>}
      <Button title="Create account" onPress={submit} loading={isLoading} />
      <Button title="Cancel" onPress={onCancel} disabled={isLoading} variant="ghost" />
    </Card>
  );
}

export function StaffScreen() {
  const user = useCurrentUser();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [issued, setIssued] = useState<IssuedCredentialsResponse | null>(null);
  const [error, setError] = useState('');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const staff = useListUsersQuery({ search: useDebounced(search), page, pageSize: 15 });
  const [update, updating] = useUpdateUserMutation();
  const [reset, resetting] = useResetCredentialsMutation();

  // The result card sits at the top and may hold a password shown only once.
  function showIssued(result: IssuedCredentialsResponse) {
    setIssued(result);
    scroll.current?.scrollTo({ y: 0, animated: true });
  }

  async function manage(account: ManagedUser, action: 'status' | 'reset') {
    const status = account.status === 'active' ? 'inactive' : 'active';
    const question =
      action === 'reset'
        ? {
            title: 'Send a new password?',
            message: `A temporary password goes to ${account.email}. The current one stops working.`,
            confirmLabel: 'Send',
          }
        : status === 'inactive'
          ? {
              title: `Deactivate ${account.fullName}?`,
              message:
                'They are signed out everywhere and cannot sign in until you reactivate the account.',
              confirmLabel: 'Deactivate',
              destructive: true,
            }
          : {
              title: `Reactivate ${account.fullName}?`,
              message: 'They can sign in again.',
              confirmLabel: 'Reactivate',
            };
    if (!(await confirmAction(question))) return;
    setError('');
    setIssued(null);
    try {
      if (action === 'reset') showIssued(await reset(account.id).unwrap());
      else await update({ id: account.id, changes: { status } }).unwrap();
    } catch (caught) {
      setError(ApiError.from(caught).message);
    }
  }
  return (
    <Screen>
      <ScreenHeader title="Staff accounts" />
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 14 }}
      >
        {creating ? (
          <NewAccount
            onCancel={() => setCreating(false)}
            onIssued={(result) => {
              setIssued(result);
              setCreating(false);
            }}
          />
        ) : (
          <Button
            title="New account"
            onPress={() => {
              setIssued(null);
              setCreating(true);
            }}
          />
        )}
        {issued && (
          <Card style={{ gap: 8 }}>
            <Text style={text.cardTitle}>{issued.user.email}</Text>
            <Text style={text.body}>{issued.delivery.message}</Text>
            {issued.temporaryPassword && (
              <Text selectable style={text.body}>
                Temporary password: {issued.temporaryPassword}
              </Text>
            )}
            <Button title="Dismiss" variant="outline" onPress={() => setIssued(null)} />
          </Card>
        )}
        <TextField
          label="Search staff"
          placeholder="Name or e-mail"
          value={search}
          onChangeText={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
        {!!error && <Alert tone="danger">{error}</Alert>}
        {staff.isLoading || (staff.isFetching && !staff.currentData) ? (
          <Spinner />
        ) : staff.isError ? (
          <ErrorState message={ApiError.from(staff.error).message} onRetry={staff.refetch} />
        ) : !staff.currentData?.items.length ? (
          <EmptyState
            title="No matching accounts"
            action={<Button title="Clear search" variant="outline" onPress={() => setSearch('')} />}
          />
        ) : (
          staff.currentData.items.map((account) => (
            <StaffCard
              key={account.id}
              account={account}
              isMe={account.id === user?.id}
              busy={updating.isLoading || resetting.isLoading}
              onStatus={() => void manage(account, 'status')}
              onReset={() => void manage(account, 'reset')}
              onIssued={showIssued}
            />
          ))
        )}
        {page > 1 && (
          <Button title="Previous accounts" variant="outline" onPress={() => setPage(page - 1)} />
        )}
        {page < (staff.currentData?.meta.totalPages ?? 0) && (
          <Button title="More accounts" variant="outline" onPress={() => setPage(page + 1)} />
        )}
      </ScrollView>
    </Screen>
  );
}
