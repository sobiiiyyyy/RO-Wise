import { toast } from 'sonner';
import { PLANT_ROLE_LABELS, PLANT_ROLES, type Plant, type PlantRole } from '@ro-wise/shared';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { ApiError } from '@/lib/errors';
import { useListMembersQuery, useRemoveMemberMutation, useUpdateMemberRoleMutation } from '../api';

interface PlantMembersModalProps {
  plant: Plant | undefined;
  open: boolean;
  onClose: () => void;
  canManage: boolean;
}

/**
 * Membership management.
 *
 * The last-manager safeguard lives in the API; this surfaces the 409 message rather
 * than swallowing it, because an operator who cannot remove a colleague needs to
 * know *why*.
 */
export function PlantMembersModal({ plant, open, onClose, canManage }: PlantMembersModalProps) {
  const plantId = plant?.id ?? '';
  const { data: members, isLoading } = useListMembersQuery(plantId, { skip: !open || !plantId });
  const [updateRole] = useUpdateMemberRoleMutation();
  const [removeMember] = useRemoveMemberMutation();

  async function handleRoleChange(userId: string, role: PlantRole) {
    try {
      await updateRole({ plantId, userId, role }).unwrap();
      toast.success('Role updated');
    } catch (error) {
      toast.error(ApiError.from(error).message);
    }
  }

  async function handleRemove(userId: string, fullName: string) {
    try {
      await removeMember({ plantId, userId }).unwrap();
      toast.success(`${fullName} removed from the plant`);
    } catch (error) {
      toast.error(ApiError.from(error).message);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="lg"
      title={`Members — ${plant?.name ?? ''}`}
      description="Membership is what gives a user access to this plant's records."
      footer={
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-brand-200 bg-white px-3 py-1.5 text-xs font-medium text-brand-700 transition hover:bg-brand-50"
        >
          Close
        </button>
      }
    >
      {isLoading ? (
        <Spinner label="Loading members…" />
      ) : !members || members.length === 0 ? (
        <EmptyState title="No members yet" description="Add a colleague to give them access." />
      ) : (
        <ul className="divide-y divide-ink-100">
          {members.map((member) => (
            <li key={member.userId} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium">{member.fullName}</p>
                <p className="truncate text-[11px] text-ink-500">{member.email}</p>
              </div>

              <Select
                aria-label={`Role for ${member.fullName}`}
                value={member.role}
                disabled={!canManage}
                onChange={(event) => void handleRoleChange(member.userId, event.target.value as PlantRole)}
                className="h-8 w-40 text-xs"
              >
                {PLANT_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {PLANT_ROLE_LABELS[role]}
                  </option>
                ))}
              </Select>

              {canManage ? (
                <button
                  type="button"
                  onClick={() => void handleRemove(member.userId, member.fullName)}
                  className="rounded-lg px-2 py-1 text-[11px] font-medium text-danger transition hover:bg-danger/10"
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
