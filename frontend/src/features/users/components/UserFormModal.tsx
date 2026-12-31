import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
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
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectCurrentUser, userUpdated } from '@/features/auth/authSlice';
import { ApiError, fieldErrorsFrom } from '@/lib/errors';
import { useAddMemberMutation, useRemoveMemberMutation, useUpdateMemberRoleMutation } from '@/features/plants/api';
import { useCreateUserMutation, useResetCredentialsMutation, useUpdateUserMutation } from '../api';

interface UserFormModalProps {
  open: boolean;
  user?: ManagedUser | undefined;
  plants: Plant[];
  /** The signed-in administrator is editing themselves: their e-mail needs a code. */
  isMe?: boolean;
  onChangeOwnEmail: () => void;
  onClose: () => void;
  onIssued: (result: IssuedCredentialsResponse) => void;
}

interface Assignment {
  plantId: string;
  role: PlantRole;
}

const toAssignments = (user?: ManagedUser): Assignment[] =>
  (user?.plants ?? []).map(({ plantId, role }) => ({ plantId, role }));

/**
 * Create a staff account (the server generates and e-mails a temporary password) or
 * edit an existing one: name, sign-in e-mail, system role and plant access.
 */
export function UserFormModal({ open, user, plants, isMe = false, onChangeOwnEmail, onClose, onIssued }: UserFormModalProps) {
  const dispatch = useAppDispatch();
  const me = useAppSelector(selectCurrentUser);
  const [createUser, createState] = useCreateUserMutation();
  const [updateUser] = useUpdateUserMutation();
  const [resetCredentials] = useResetCredentialsMutation();
  const [addMember] = useAddMemberMutation();
  const [updateMemberRole] = useUpdateMemberRoleMutation();
  const [removeMember] = useRemoveMemberMutation();
  const [saving, setSaving] = useState(false);
  const [sendPassword, setSendPassword] = useState(true);
  // What the server already has, so retrying after a partial failure repeats nothing.
  const saved = useRef<{ email: string; plants: Assignment[]; owesPassword: boolean }>({ email: '', plants: [], owesPassword: false });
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
    setAssignments(toAssignments(user));
    setSendPassword(true);
    saved.current = { email: user?.email ?? '', plants: toAssignments(user), owesPassword: false };
    setErrors({});
    setFormError(null);
  }, [open, user]);

  const unassigned = plants.filter((plant) => !assignments.some((entry) => entry.plantId === plant.id));

  const emailChanged = Boolean(user) && email.trim().toLowerCase() !== saved.current.email.toLowerCase();

  async function savePlants(userId: string) {
    const wanted = globalRole === 'super_admin' ? saved.current.plants : assignments;
    for (const entry of wanted) {
      const before = saved.current.plants.find((item) => item.plantId === entry.plantId);
      if (before?.role === entry.role) continue;
      if (before) await updateMemberRole({ userId, ...entry }).unwrap();
      else await addMember({ userId, ...entry }).unwrap();
      saved.current.plants = [...saved.current.plants.filter((item) => item.plantId !== entry.plantId), entry];
    }
    for (const entry of saved.current.plants) {
      if (wanted.some((item) => item.plantId === entry.plantId)) continue;
      await removeMember({ userId, plantId: entry.plantId }).unwrap();
      saved.current.plants = saved.current.plants.filter((item) => item.plantId !== entry.plantId);
    }
  }

  async function submit() {
    if (user) setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      if (user) {
        const updated = await updateUser({
          id: user.id,
          changes: { fullName, globalRole, ...(emailChanged ? { email } : {}) },
        }).unwrap();
        if (emailChanged && sendPassword && user.status === 'active') saved.current.owesPassword = true;
        // The top bar shows the signed-in administrator's name from the session.
        if (isMe && me) dispatch(userUpdated({ ...me, fullName: updated.fullName }));
        saved.current.email = email.trim();
        if (user.status === 'active') await savePlants(user.id);
        const issued = saved.current.owesPassword ? await resetCredentials(user.id).unwrap() : null;
        onClose();
        if (issued) onIssued(issued);
        else toast.success(emailChanged ? `${fullName} now signs in with ${email.trim()}` : 'Changes saved');
      } else {
        const result = await createUser({ email, fullName, globalRole, plants: assignments }).unwrap();
        onClose();
        onIssued(result);
      }
    } catch (error) {
      const apiError = ApiError.from(error);
      const fields = fieldErrorsFrom(error);
      if (apiError.code === 'CONFLICT' && /already exists/.test(apiError.message)) fields.email = apiError.message;
      setErrors(fields);
      if (Object.keys(fields).length === 0) setFormError(apiError.message);
    } finally {
      setSaving(false);
    }
  }

  const busy = createState.isLoading || saving;

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="lg"
      title={user ? `Edit ${user.fullName}` : 'New staff account'}
      description={
        user
          ? 'Change their name, sign-in e-mail, role or plant access.'
          : 'A temporary password is generated and e-mailed. The person must choose their own password at first sign-in.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            {user ? (emailChanged && sendPassword && user.status === 'active' ? 'Save & send new password' : 'Save changes') : 'Create account & send credentials'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="user-name" required error={errors.fullName}>
          <Input id="user-name" value={fullName} onChange={(event) => setFullName(event.target.value)} invalid={Boolean(errors.fullName)} />
        </Field>
        <Field label="Work e-mail" htmlFor="user-email" required error={errors.email} hint={isMe ? undefined : 'Sign-in codes are sent here, so it must be a mailbox they can open.'}>
          <Input
            id="user-email"
            type="email"
            value={email}
            disabled={isMe}
            onChange={(event) => setEmail(event.target.value)}
            invalid={Boolean(errors.email)}
          />
          {isMe ? (
            <button type="button" onClick={onChangeOwnEmail} className="mt-1.5 text-xs font-medium text-brand-700 hover:underline">
              Change your e-mail with a confirmation code
            </button>
          ) : null}
        </Field>
        {emailChanged ? (
          <div className="rounded-lg border border-warning/25 bg-warning/5 p-3.5 text-xs leading-relaxed text-ink-700 sm:col-span-2">
            <p>
              Saving signs {user?.fullName} out everywhere. Both the old and new address are told about the change.
            </p>
            {user?.status === 'active' ? (
              <label className="mt-2.5 flex items-start gap-2 text-[13px] font-medium text-ink-900">
                <input
                  type="checkbox"
                  checked={sendPassword}
                  onChange={(event) => setSendPassword(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-ink-300 accent-brand-600"
                />
                E-mail a new temporary password to the new address. Keep this on if the account is going to a different person.
              </label>
            ) : null}
          </div>
        ) : null}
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

      {globalRole !== 'super_admin' && user?.status !== 'inactive' ? (
        <fieldset className="mt-5">
          <legend className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-500">Plant access</legend>
          {assignments.length === 0 ? (
            <p className="rounded-lg border border-dashed border-ink-300 px-3 py-3 text-xs text-ink-500">
              No plants yet. A staff account without a plant can sign in but sees no data.
            </p>
          ) : (
            <ul className="space-y-2">
              {assignments.map((entry, index) => (
                <li key={entry.plantId} className="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[1fr_180px_auto] [&>*:nth-child(2)]:col-start-1 [&>*:nth-child(2)]:row-start-2 sm:[&>*:nth-child(2)]:col-start-auto sm:[&>*:nth-child(2)]:row-start-auto">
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
