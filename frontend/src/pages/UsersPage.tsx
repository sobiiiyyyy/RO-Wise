import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { KeyRound, Mail, Pencil, Power, Search, ShieldCheck, UserPlus } from 'lucide-react';
import {
  GLOBAL_ROLE_LABELS,
  PLANT_ROLE_LABELS,
  type IssuedCredentialsResponse,
  type ManagedUser,
  type UserStatus,
} from '@ro-wise/shared';
import { PageHeader } from '@/components/ui/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { StatusPill } from '@/components/ui/StatusPill';
import { TableSkeleton, TilesSkeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { Pagination } from '@/components/ui/Pagination';
import { KpiTile, StatStrip } from '@/components/ui/Stat';
import { useAppSelector } from '@/app/hooks';
import { selectCurrentUser } from '@/features/auth/authSlice';
import { useListPlantsQuery } from '@/features/plants/api';
import { useListUsersQuery, useResetCredentialsMutation, useUpdateUserMutation } from '@/features/users/api';
import { UserFormModal } from '@/features/users/components/UserFormModal';
import { ChangeEmailModal } from '@/features/users/components/ChangeEmailModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CredentialsResultModal } from '@/features/users/components/CredentialsResultModal';
import { ApiError } from '@/lib/errors';
import { formatDate, formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useDebounced } from '@/hooks/useDebounced';

/** Staff accounts — super administrator only. */
export function UsersPage() {
  const me = useAppSelector(selectCurrentUser);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | UserStatus>('');
  const [page, setPage] = useState(1);
  const searched = useDebounced(search);
  useEffect(() => setPage(1), [searched, status]);

  const { data, isLoading, isError, refetch } = useListUsersQuery({
    search: searched || undefined,
    status: status || undefined,
    page,
    pageSize: 20,
  });
  const { data: plantsData } = useListPlantsQuery({ pageSize: 100 });
  const [updateUser] = useUpdateUserMutation();
  const [resetCredentials, resetState] = useResetCredentialsMutation();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ManagedUser | undefined>(undefined);
  const [emailOpen, setEmailOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ user: ManagedUser; kind: 'status' | 'reset' } | null>(null);
  const [acting, setActing] = useState(false);
  const [issued, setIssued] = useState<IssuedCredentialsResponse | null>(null);

  const users = data?.items ?? [];
  const pending = users.filter((user) => user.mustChangePassword).length;
  const inactive = users.filter((user) => user.status === 'inactive').length;

  async function toggleStatus(user: ManagedUser) {
    const next: UserStatus = user.status === 'active' ? 'inactive' : 'active';
    try {
      await updateUser({ id: user.id, changes: { status: next } }).unwrap();
      toast.success(next === 'inactive' ? `${user.fullName} deactivated — signed out everywhere` : `${user.fullName} reactivated`);
    } catch (error) {
      toast.error(ApiError.from(error).message);
    }
  }

  async function reset(user: ManagedUser) {
    try {
      setIssued(await resetCredentials(user.id).unwrap());
    } catch (error) {
      toast.error(ApiError.from(error).message);
    }
  }

  async function runPending() {
    if (!pendingAction) return;
    setActing(true);
    if (pendingAction.kind === 'reset') await reset(pendingAction.user);
    else await toggleStatus(pendingAction.user);
    setActing(false);
    setPendingAction(null);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff accounts"
        description="Each new account is e-mailed a temporary password, which must be changed at first sign-in."
        actions={
          <Button
            onClick={() => {
              setEditing(undefined);
              setFormOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4" aria-hidden />
            New account
          </Button>
        }
      />

      {isLoading ? (
        <TilesSkeleton label="Loading account totals…" />
      ) : (
        <StatStrip>
          <KpiTile title="Accounts" value={data?.meta.total ?? '—'} />
          <KpiTile
            title="Temporary passwords"
            caption="Not yet replaced (this page)"
            value={pending}
            tone={pending > 0 ? 'warning' : 'success'}
          />
          <KpiTile
            title="Deactivated"
            caption="On this page"
            value={inactive}
          />
        </StatStrip>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" aria-hidden />
          <Input aria-label="Search accounts" placeholder="Search name or e-mail" className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <div className="w-full sm:w-44">
          <Select aria-label="Filter by status" value={status} onChange={(event) => setStatus(event.target.value as '' | UserStatus)}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
          </Select>
        </div>
      </div>

      {isError ? (
        <Alert tone="danger" title="Could not load accounts">
          <button type="button" className="underline" onClick={() => void refetch()}>
            Retry
          </button>
        </Alert>
      ) : isLoading ? (
        <TableSkeleton label="Loading accounts…" columns={6} />
      ) : users.length === 0 ? (
        <EmptyState
          title="No accounts match"
          description="Try a different name, e-mail or status."
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setSearch('');
                setStatus('');
              }}
            >
              Clear filters
            </Button>
          }
        />
      ) : (
        <Card flush className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table lg:min-w-[720px]">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>System role</th>
                  <th>Plant access</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th className="text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const isMe = user.id === me?.id;
                  const initials = user.fullName
                    .split(' ')
                    .map((part) => part[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase();
                  return (
                    <tr key={user.id} className={cn(user.status === 'inactive' && 'opacity-60')}>
                      <td>
                        <div className="flex items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-100 text-[11px] font-semibold text-ink-700">
                            {initials}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-ink-900">
                              {user.fullName}
                              {isMe ? <span className="ml-1.5 text-[11px] font-normal text-ink-500">(you)</span> : null}
                            </p>
                            <p className="truncate text-[11px] text-ink-500">{user.email}</p>
                          </div>
                        </div>
                      </td>
                      <td data-label="System role">
                        {user.globalRole === 'super_admin' ? (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium text-brand-700">
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                            {GLOBAL_ROLE_LABELS.super_admin}
                          </span>
                        ) : (
                          <span className="text-[13px] text-ink-700">Staff</span>
                        )}
                      </td>
                      <td data-label="Plant access" className="max-w-[280px]">
                        {user.globalRole === 'super_admin' ? (
                          <span className="text-xs text-ink-500">All plants</span>
                        ) : user.plants.length === 0 ? (
                          <span className="text-xs text-warning">No plant assigned</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {user.plants.map((plant) => (
                              <span
                                key={plant.plantId}
                                title={plant.name}
                                className="rounded-md bg-ink-100 px-1.5 py-0.5 text-[11px] text-ink-700"
                              >
                                {plant.code} · {PLANT_ROLE_LABELS[plant.role]}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td data-label="Status">
                        {user.status === 'inactive' ? (
                          <StatusPill label="Deactivated" />
                        ) : user.mustChangePassword ? (
                          <span title={user.tempPasswordExpiresAt ? `Temporary password expires ${formatDateTime(user.tempPasswordExpiresAt)}` : undefined}>
                            <StatusPill label="Awaiting first sign-in" tone="warning" />
                          </span>
                        ) : (
                          <StatusPill label="Active" tone="success" />
                        )}
                      </td>
                      <td data-label="Last sign-in" className="num whitespace-nowrap text-[13px] text-ink-600">{user.lastLoginAt ? formatDate(user.lastLoginAt) : 'Never'}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          <ActionButton
                            onClick={() => {
                              setEditing(user);
                              setFormOpen(true);
                            }}
                            icon={<Pencil className="h-3 w-3" aria-hidden />}
                            label="Edit"
                          />
                          {isMe ? (
                            <ActionButton onClick={() => setEmailOpen(true)} icon={<Mail className="h-3 w-3" aria-hidden />} label="Change e-mail" />
                          ) : null}
                          {!isMe && user.status === 'active' ? (
                            <ActionButton
                              onClick={() => setPendingAction({ user, kind: 'reset' })}
                              disabled={resetState.isLoading}
                              icon={<KeyRound className="h-3 w-3" aria-hidden />}
                              label="Send new password"
                              compact
                            />
                          ) : null}
                          {!isMe ? (
                            <ActionButton
                              onClick={() => (user.status === 'active' ? setPendingAction({ user, kind: 'status' }) : void toggleStatus(user))}
                              icon={<Power className="h-3 w-3" aria-hidden />}
                              label={user.status === 'active' ? 'Deactivate' : 'Reactivate'}
                              danger={user.status === 'active'}
                              compact
                            />
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data ? <Pagination meta={data.meta} onPage={setPage} noun="accounts" /> : null}
        </Card>
      )}

      <UserFormModal
        open={formOpen}
        user={editing}
        plants={plantsData?.items ?? []}
        isMe={editing !== undefined && editing.id === me?.id}
        onChangeOwnEmail={() => {
          setFormOpen(false);
          setEditing(undefined);
          setEmailOpen(true);
        }}
        onClose={() => {
          setFormOpen(false);
          setEditing(undefined);
        }}
        onIssued={setIssued}
      />
      <ChangeEmailModal open={emailOpen} onClose={() => setEmailOpen(false)} />
      <ConfirmDialog
        open={pendingAction !== null}
        title={pendingAction?.kind === 'reset' ? 'Send a new password?' : `Deactivate ${pendingAction?.user.fullName ?? ''}?`}
        confirmLabel={pendingAction?.kind === 'reset' ? 'Send new password' : 'Deactivate account'}
        danger={pendingAction?.kind === 'status'}
        loading={acting}
        onConfirm={() => void runPending()}
        onClose={() => setPendingAction(null)}
      >
        {pendingAction?.kind === 'reset'
          ? `A temporary password goes to ${pendingAction.user.email}. Their current password stops working and they are signed out everywhere.`
          : 'They are signed out everywhere and cannot sign in until you reactivate the account. Their records are kept.'}
      </ConfirmDialog>
      <CredentialsResultModal result={issued} onClose={() => setIssued(null)} />
    </div>
  );
}

function ActionButton({
  onClick,
  icon,
  label,
  danger = false,
  disabled = false,
  compact = false,
}: {
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition disabled:opacity-50',
        compact && 'lg:max-xl:p-2.5',
        danger ? 'text-danger hover:bg-danger/8' : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900'
      )}
    >
      {icon}
      {/* Icons only at small laptop widths, or the last action falls off the table's edge. */}
      <span className={cn(compact && 'lg:max-xl:sr-only')}>{label}</span>
    </button>
  );
}
