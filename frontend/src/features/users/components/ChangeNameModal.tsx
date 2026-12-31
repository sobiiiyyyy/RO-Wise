import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { selectCurrentUser, userUpdated } from '@/features/auth/authSlice';
import { ApiError, fieldErrorsFrom } from '@/lib/errors';
import { useUpdateUserMutation } from '../api';

/** A super administrator's own display name. Other people's names are edited from Staff. */
export function ChangeNameModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useAppSelector(selectCurrentUser);
  const dispatch = useAppDispatch();
  const [updateUser, { isLoading }] = useUpdateUserMutation();
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const savedName = me?.fullName ?? '';

  useEffect(() => {
    if (!open) return;
    setFullName(savedName);
    setError(undefined);
  }, [open, savedName]);

  async function save() {
    if (!me) return;
    setError(undefined);
    try {
      const saved = await updateUser({ id: me.id, changes: { fullName } }).unwrap();
      onClose();
      dispatch(userUpdated({ ...me, fullName: saved.fullName }));
      toast.success(`Your name is now ${saved.fullName}`);
    } catch (caught) {
      setError(fieldErrorsFrom(caught).fullName ?? ApiError.from(caught).message);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Change your name"
      description="Shown in the menu, on readings you record and in the audit log."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isLoading}>
            Cancel
          </Button>
          <Button type="submit" form="change-name-form" loading={isLoading} disabled={fullName.trim() === savedName}>
            Save name
          </Button>
        </>
      }
    >
      <form
        id="change-name-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field label="Full name" htmlFor="own-name" required error={error}>
          <Input id="own-name" autoComplete="name" autoFocus value={fullName} onChange={(event) => setFullName(event.target.value)} invalid={Boolean(error)} />
        </Field>
      </form>
    </Modal>
  );
}
