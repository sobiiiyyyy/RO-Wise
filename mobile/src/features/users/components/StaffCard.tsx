import { useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import {
  GLOBAL_ROLE_LABELS,
  PLANT_ROLE_LABELS,
  updateUserSchema,
  type IssuedCredentialsResponse,
  type ManagedUser,
} from '@ro-wise/shared';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Feedback';
import { StatusPill } from '@/components/ui/StatusPill';
import { TextField } from '@/components/ui/TextField';
import { ApiError, zodFieldErrors } from '@/lib/errors';
import { colors, fonts, text } from '@/theme';
import { useResetCredentialsMutation, useUpdateUserMutation } from '../api';

interface StaffCardProps {
  account: ManagedUser;
  isMe: boolean;
  busy: boolean;
  onStatus: () => void;
  onReset: () => void;
  onIssued: (result: IssuedCredentialsResponse) => void;
}

/** One staff account: who they are, what they can reach, and the actions on it. */
export function StaffCard({ account, isMe, busy, onStatus, onReset, onIssued }: StaffCardProps) {
  const [editing, setEditing] = useState(false);
  const active = account.status === 'active';
  const initials = account.fullName
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  const plants = account.plants
    .map((plant) => `${plant.code} (${PLANT_ROLE_LABELS[plant.role]})`)
    .join(', ');

  return (
    <Card style={{ gap: 12 }}>
      <View style={styles.top}>
        <View style={styles.avatar}>
          <Text style={styles.initials}>{initials}</Text>
        </View>
        <View style={styles.who}>
          <Text style={text.cardTitle}>
            {account.fullName}
            {isMe ? ' (you)' : ''}
          </Text>
          <Text style={text.secondary}>{account.email}</Text>
        </View>
        <StatusPill
          label={!active ? 'Deactivated' : account.mustChangePassword ? 'Invited' : 'Active'}
          tone={!active ? 'neutral' : account.mustChangePassword ? 'warning' : 'success'}
        />
      </View>
      <Text style={text.body}>
        {account.globalRole === 'super_admin'
          ? `${GLOBAL_ROLE_LABELS.super_admin}, all plants`
          : plants || 'No plant assigned'}
      </Text>
      {isMe ? (
        <Text style={text.secondary}>Change your own name and e-mail from Account.</Text>
      ) : editing ? (
        <EditAccount
          account={account}
          onDone={(issued) => {
            setEditing(false);
            if (issued) onIssued(issued);
          }}
        />
      ) : (
        <View style={styles.actions}>
          <Button
            title="Edit"
            accessibilityLabel={`Edit ${account.fullName}`}
            size="sm"
            variant="outline"
            disabled={busy}
            style={styles.action}
            onPress={() => setEditing(true)}
          />
          {active && (
            <Button
              title="New password"
              size="sm"
              variant="outline"
              disabled={busy}
              style={styles.action}
              onPress={onReset}
            />
          )}
          <Button
            title={active ? 'Deactivate' : 'Reactivate'}
            size="sm"
            variant={active ? 'danger-outline' : 'outline'}
            disabled={busy}
            style={styles.action}
            onPress={onStatus}
          />
        </View>
      )}
    </Card>
  );
}

function EditAccount({
  account,
  onDone,
}: {
  account: ManagedUser;
  onDone: (issued?: IssuedCredentialsResponse) => void;
}) {
  const [fullName, setFullName] = useState(account.fullName);
  const [email, setEmail] = useState(account.email);
  const [sendPassword, setSendPassword] = useState(true);
  const [owesPassword, setOwesPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [update] = useUpdateUserMutation();
  const [reset] = useResetCredentialsMutation();
  const emailChanged = email.trim().toLowerCase() !== account.email.toLowerCase();
  const canSend = account.status === 'active';

  async function save() {
    const parsed = updateUserSchema.safeParse({ fullName, ...(emailChanged ? { email } : {}) });
    if (!parsed.success) return setErrors(zodFieldErrors(parsed.error.issues));
    setErrors({});
    setFormError('');
    setSaving(true);
    // Remembered across a retry: once the e-mail is saved it no longer counts as changed.
    const send = owesPassword || (emailChanged && sendPassword && canSend);
    try {
      await update({ id: account.id, changes: parsed.data }).unwrap();
      setOwesPassword(send);
      onDone(send ? await reset(account.id).unwrap() : undefined);
    } catch (caught) {
      setFormError(ApiError.from(caught).message);
      setSaving(false);
    }
  }

  return (
    <View>
      <TextField
        label="Full name"
        value={fullName}
        onChangeText={setFullName}
        autoCapitalize="words"
        error={errors.fullName}
      />
      <TextField
        testID="staff-email"
        label="Work e-mail"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        error={errors.email}
        hint="Sign-in codes are sent here, so it must be a mailbox they can open."
      />
      {emailChanged && canSend && (
        <View style={styles.toggle}>
          <Switch
            accessibilityLabel="E-mail a new temporary password"
            value={sendPassword}
            onValueChange={setSendPassword}
            trackColor={{ true: colors.brand[600], false: colors.ink[300] }}
          />
          <Text style={[text.body, styles.who]}>
            E-mail a new temporary password to the new address. Keep this on if the account is
            going to a different person.
          </Text>
        </View>
      )}
      {!!formError && <Alert tone="danger">{formError}</Alert>}
      <View style={styles.actions}>
        <Button
          title="Cancel"
          variant="ghost"
          disabled={saving}
          style={styles.action}
          onPress={() => onDone()}
        />
        <Button title="Save changes" loading={saving} style={styles.action} onPress={() => void save()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.ink[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink[700] },
  who: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1, minHeight: 44, paddingHorizontal: 12 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
});
