import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  GLOBAL_ROLE_LABELS,
  GLOBAL_ROLES,
  PLANT_ROLE_LABELS,
  PLANT_ROLES,
  type GlobalRole,
  type IssuedCredentialsResponse,
  type ManagedUser,
  type Plant,
  type PlantRole,
} from '@ro-wise/shared';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Alert } from '@/components/ui/Alert';
import { ApiError, fieldErrorsFrom } from '@/lib/errors';
import { useCreateUserMutation, useUpdateUserMutation } from '../api';

interface UserFormModalProps {
  open: boolean;
  user?: ManagedUser | undefined;
  plants: Plant[];
  onClose: () => void;
  onIssued: (result: IssuedCredentialsResponse) => void;
}

interface Assignment {
  plantId: string;
  role: PlantRole;
}

/**
 * Create a staff account (the server generates and e-mails a temporary password) or
 * edit an existing one's name and system role. Plant roles of existing accounts are
 * managed from the plant's Members dialog.
 */
export function UserFormModal({ open, user, plants, onClose, onIssued }: UserFormModalProps) {
  const [createUser, createState] = useCreateUserMutation();
  const [updateUser, updateState] = useUpdateUserMutation();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [globalRole, setGlobalRole] = useState<GlobalRole>('user');
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEmail(user?.email ?? '');
    setFullName(user?.fullName ?? '');
    setGlobalRole(user?.globalRole ?? 'user');
    setAssignments([]);
    setErrors({});
    setFormError(null);
  }, [open, user]);

  const unassigned = plants.filter((plant) => !assignments.some((entry) => entry.plantId === plant.id));

  async function submit() {
    setErrors({});
    setFormError(null);
    try {
      if (user) {
        await updateUser({ id: user.id, changes: { fullName, globalRole } }).unwrap();
        onClose();
      } else {
        const result = await createUser({ email, fullName, globalRole, plants: assignments }).unwrap();
        onClose();
        onIssued(result);
      }
    } catch (error) {
      const apiError = ApiError.from(error);
      const fields = fieldErrorsFrom(error);
      if (apiError.code === 'CONFLICT' && !user) fields.email = apiError.message;
      setErrors(fields);
      if (Object.keys(fields).length === 0) setFormError(apiError.message);
    }
  }

  const busy = createState.isLoading || updateState.isLoading;

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="lg"
      title={user ? `Edit ${user.fullName}` : 'New staff account'}
      description={
        user
          ? 'Change the display name or system role. Plant roles are managed from each plant’s Members dialog.'
          : 'A temporary password is generated and e-mailed. The person must choose their own password at first sign-in.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            {user ? 'Save changes' : 'Create account & send credentials'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="user-name" required error={errors.fullName}>
          <Input id="user-name" value={fullName} onChange={(event) => setFullName(event.target.value)} invalid={Boolean(errors.fullName)} />
        </Field>
        <Field label="Work e-mail" htmlFor="user-email" required error={errors.email} hint={user ? 'E-mail cannot be changed' : undefined}>
          <Input
            id="user-email"
            type="email"
            value={email}
            disabled={Boolean(user)}
            onChange={(event) => setEmail(event.target.value)}
            invalid={Boolean(errors.email)}
          />
        </Field>
        <Field
          label="System role"
          htmlFor="user-role"
          className="sm:col-span-2"
          hint={globalRole === 'super_admin' ? 'Full access to every plant and to staff administration.' : 'Access comes from plant roles below.'}
        >
          <Select id="user-role" value={globalRole} onChange={(event) => setGlobalRole(event.target.value as GlobalRole)}>
            {GLOBAL_ROLES.map((role) => (
              <option key={role} value={role}>
                {role === 'user' ? 'Staff (plant roles only)' : GLOBAL_ROLE_LABELS[role]}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {!user ? (
        <fieldset className="mt-5">
          <legend className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-500">Plant access</legend>
          {assignments.length === 0 ? (
            <p className="rounded-lg border border-dashed border-ink-300 px-3 py-3 text-xs text-ink-500">
              No plants yet. A staff account without a plant can sign in but sees no data.
            </p>
          ) : (
            <ul className="space-y-2">
              {assignments.map((entry, index) => (
                <li key={entry.plantId} className="grid grid-cols-[1fr_180px_auto] items-center gap-2">
                  <Select
                    aria-label={`Plant ${index + 1}`}
                    value={entry.plantId}
                    onChange={(event) =>
                      setAssignments((list) => list.map((item, i) => (i === index ? { ...item, plantId: event.target.value } : item)))
                    }
                  >
                    {[plants.find((plant) => plant.id === entry.plantId), ...unassigned]
                      .filter((plant): plant is Plant => Boolean(plant))
                      .map((plant) => (
                        <option key={plant.id} value={plant.id}>
                          {plant.name} · {plant.code}
                        </option>
                      ))}
                  </Select>
                  <Select
                    aria-label={`Role at plant ${index + 1}`}
                    value={entry.role}
                    onChange={(event) =>
                      setAssignments((list) =>
                        list.map((item, i) => (i === index ? { ...item, role: event.target.value as PlantRole } : item))
                      )
                    }
                  >
                    {PLANT_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {PLANT_ROLE_LABELS[role]}
                      </option>
                    ))}
                  </Select>
                  <button
                    type="button"
                    aria-label="Remove plant"
                    onClick={() => setAssignments((list) => list.filter((_, i) => i !== index))}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-500 transition hover:bg-ink-100 hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {unassigned.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              className="mt-2"
              onClick={() => setAssignments((list) => [...list, { plantId: unassigned[0]!.id, role: 'operator' }])}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Add plant
            </Button>
          ) : null}
        </fieldset>
      ) : null}

      {formError ? (
        <Alert tone="danger" title="Not saved" className="mt-4">
          {formError}
        </Alert>
      ) : null}
    </Modal>
  );
}
