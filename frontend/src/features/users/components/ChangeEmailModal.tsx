import { useEffect, useState } from 'react';
import type { EmailChangeChallenge } from '@ro-wise/shared';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { OtpInput } from '@/components/ui/OtpInput';
import { selectCurrentUser, signedOut } from '@/features/auth/authSlice';
import { codeDestination } from '@/lib/demoMail';
import { ApiError, fieldErrorsFrom } from '@/lib/errors';
import { useConfirmEmailChangeMutation, useRequestEmailChangeMutation } from '../api';

/**
 * A super administrator's own sign-in e-mail: current password, then the code sent to
 * the new address. The address only changes once the code proves the mailbox works.
 */
export function ChangeEmailModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useAppSelector(selectCurrentUser);
  const dispatch = useAppDispatch();
  const [request, requestState] = useRequestEmailChangeMutation();
  const [confirm, confirmState] = useConfirmEmailChangeMutation();
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [challenge, setChallenge] = useState<EmailChangeChallenge | null>(null);
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNewEmail('');
    setCurrentPassword('');
    setChallenge(null);
    setCode('');
    setErrors({});
    setFormError(null);
  }, [open]);

  async function sendCode() {
    setErrors({});
    setFormError(null);
    setCode('');
    try {
      setChallenge(await request({ newEmail, currentPassword }).unwrap());
    } catch (error) {
      const fields = fieldErrorsFrom(error);
      const apiError = ApiError.from(error);
      if (apiError.code === 'CONFLICT') fields.newEmail = apiError.message;
      setErrors(fields);
      if (Object.keys(fields).length === 0) setFormError(apiError.message);
    }
  }

  async function submitCode(value = code) {
    if (!challenge || confirmState.isLoading) return;
    setFormError(null);
    try {
      await confirm({ challengeId: challenge.challengeId, code: value }).unwrap();
      onClose();
      dispatch(signedOut('email')); // the route guard shows the sign-in page with the reason
    } catch (error) {
      setCode('');
      setFormError(ApiError.from(error).message);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Change your sign-in e-mail"
      description={me ? `Currently ${me.email}` : undefined}
      footer={
        challenge ? (
          <>
            <Button variant="secondary" onClick={() => setChallenge(null)} disabled={confirmState.isLoading}>
              Back
            </Button>
            <Button onClick={() => void submitCode()} loading={confirmState.isLoading} disabled={code.length !== 6}>
              Confirm new e-mail
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={requestState.isLoading}>
              Cancel
            </Button>
            <Button type="submit" form="change-email-form" loading={requestState.isLoading} disabled={!newEmail || !currentPassword}>
              Send code
            </Button>
          </>
        )
      }
    >
      {formError ? (
        <Alert tone="danger" className="mb-4">
          {formError}
        </Alert>
      ) : null}
      {challenge ? (
        <div className="space-y-4">
          <p className="break-words text-sm text-ink-700">{codeDestination(challenge.delivery, challenge.newEmail)}</p>
          <OtpInput
            length={6}
            label="Confirmation code"
            value={code}
            onChange={setCode}
            onComplete={(value) => void submitCode(value)}
            invalid={Boolean(formError)}
            disabled={confirmState.isLoading}
          />
          <p className="text-xs text-ink-500">You will be signed out everywhere and sign in again with the new address.</p>
        </div>
      ) : (
        <form
          id="change-email-form"
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void sendCode();
          }}
        >
          <Field label="New e-mail" htmlFor="new-email" required error={errors.newEmail} hint="Use a mailbox you can open now. Sign-in codes will go there.">
            <Input id="new-email" type="email" autoComplete="email" autoFocus value={newEmail} onChange={(event) => setNewEmail(event.target.value)} invalid={Boolean(errors.newEmail)} />
          </Field>
          <Field label="Current password" htmlFor="email-current-password" required error={errors.currentPassword}>
            <Input id="email-current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} invalid={Boolean(errors.currentPassword)} />
          </Field>
        </form>
      )}
    </Modal>
  );
}
