import { useState } from 'react';
import { Text } from 'react-native';
import { requestEmailChangeSchema, type EmailChangeChallenge } from '@ro-wise/shared';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Feedback';
import { CodeField, PasswordField, TextField } from '@/components/ui/TextField';
import { signedOut } from '@/features/auth/authSlice';
import { codeDestination } from '@/lib/demoMail';
import { ApiError, fieldErrorsFrom, zodFieldErrors } from '@/lib/errors';
import { clearRefreshToken } from '@/lib/sessionStore';
import { useAppDispatch } from '@/store/hooks';
import { text } from '@/theme';
import { useConfirmEmailChangeMutation, useRequestEmailChangeMutation } from '../api';

/**
 * A super administrator's own sign-in e-mail: current password, then the code sent to
 * the new address. Nothing changes until that code proves the mailbox works.
 */
export function ChangeOwnEmail({ onCancel }: { onCancel: () => void }) {
  const dispatch = useAppDispatch();
  const [request, requesting] = useRequestEmailChangeMutation();
  const [confirm, confirming] = useConfirmEmailChangeMutation();
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [challenge, setChallenge] = useState<EmailChangeChallenge | null>(null);
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState('');

  async function sendCode() {
    setFormError('');
    const parsed = requestEmailChangeSchema.safeParse({ newEmail, currentPassword });
    if (!parsed.success) return setErrors(zodFieldErrors(parsed.error.issues));
    setErrors({});
    try {
      const next = await request(parsed.data).unwrap();
      setCode('');
      setChallenge(next);
    } catch (caught) {
      const fields = fieldErrorsFrom(caught);
      setErrors(fields);
      if (!Object.keys(fields).length) setFormError(ApiError.from(caught).message);
    }
  }

  async function submitCode(value = code) {
    if (!challenge || value.length !== 6 || confirming.isLoading) return;
    setFormError('');
    try {
      await confirm({ challengeId: challenge.challengeId, code: value }).unwrap();
      await clearRefreshToken();
      dispatch(signedOut('email'));
    } catch (caught) {
      setCode('');
      setFormError(ApiError.from(caught).message);
    }
  }

  return (
    <Card style={{ gap: 8 }}>
      <Text style={text.cardTitle}>Change your sign-in e-mail</Text>
      {!!formError && <Alert tone="danger">{formError}</Alert>}
      {challenge ? (
        <>
          <Text style={text.body}>{codeDestination(challenge.delivery, challenge.newEmail)}</Text>
          <CodeField
            testID="email-change-code"
            label="Confirmation code"
            value={code}
            onChange={setCode}
            onComplete={(value) => void submitCode(value)}
            editable={!confirming.isLoading}
          />
          <Text style={text.secondary}>
            You will be signed out everywhere and sign in again with the new address.
          </Text>
          <Button
            title="Confirm new e-mail"
            disabled={code.length !== 6}
            loading={confirming.isLoading}
            onPress={() => void submitCode()}
          />
          <Button
            title="Back"
            variant="ghost"
            disabled={confirming.isLoading}
            onPress={() => setChallenge(null)}
          />
        </>
      ) : (
        <>
          <TextField
            testID="email-change-new"
            label="New e-mail"
            value={newEmail}
            onChangeText={setNewEmail}
            keyboardType="email-address"
            error={errors.newEmail}
            hint="Use a mailbox you can open now. Sign-in codes will go there."
          />
          <PasswordField
            testID="email-change-password"
            label="Current password"
            value={currentPassword}
            onChangeText={setCurrentPassword}
            error={errors.currentPassword}
          />
          <Button title="Send code" loading={requesting.isLoading} onPress={() => void sendCode()} />
          <Button title="Cancel" variant="ghost" disabled={requesting.isLoading} onPress={onCancel} />
        </>
      )}
    </Card>
  );
}
