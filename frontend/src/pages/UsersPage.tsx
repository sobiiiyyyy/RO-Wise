import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { KeyRound, Pencil, Plus, Power, Search, ShieldCheck, UserPlus, Users } from 'lucide-react';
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
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { Pagination } from '@/components/ui/Pagination';
import { KpiTile } from '@/components/ui/Stat';
import { useAppSelector } from '@/app/hooks';
import { selectCurrentUser } from '@/features/auth/authSlice';
import { useListPlantsQuery } from '@/features/plants/api';
import { useListUsersQuery, useResetCredentialsMutation, useUpdateUserMutation } from '@/features/users/api';
import { UserFormModal } from '@/features/users/components/UserFormModal';
import { CredentialsResultModal } from '@/features/users/components/CredentialsResultModal';
import { ApiError } from '@/lib/errors';
import { formatDate, formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';

/** Staff accounts — super administrator only. */
export function UsersPage() {
  const me = useAppSelector(selectCurrentUser);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | UserStatus>('');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [search, status]);

  const { data, isLoading, isError, refetch } = useListUsersQuery({
    search: search || undefined,
    status: status || undefined,
    page,
    pageSize: 20,
  });
  const { data: plantsData } = useListPlantsQuery({ pageSize: 100 });
  const [updateUser] = useUpdateUserMutation();
  const [resetCredentials, resetState] = useResetCredentialsMutation();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ManagedUser | undefined>(undefined);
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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Staff accounts"
        description="Create accounts for plant staff. Credentials are e-mailed with a temporary password that must be changed at first sign-in."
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

      <section className="grid gap-4 sm:grid-cols-3">
        <KpiTile title="Accounts" value={data?.meta.total ?? '—'} icon={<Users className="h-4 w-4" aria-hidden />} tone="neutral" />
        <KpiTile
          title="Temporary passwords outstanding"
          caption="Still on a temporary password (this page)"
          value={pending}
          icon={<KeyRound className="h-4 w-4" aria-hidden />}
          tone={pending > 0 ? 'warning' : 'success'}
        />
        <KpiTile
          title="Deactivated"
          caption="On this page"
          value={inactive}
          icon={<Power className="h-4 w-4" aria-hidden />}
          tone="neutral"
        />
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" aria-hidden />
          <Input aria-label="Search accounts" placeholder="Search name or e-mail" className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <div className="w-44">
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
        <Spinner label="Loading accounts…" />
      ) : users.length === 0 ? (
        <EmptyState
          title="No accounts match"
          action={
            <Button size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden />
              New account
            </Button>
          }
        />
      ) : (
        <Card flush className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="data-table min-w-[960px]">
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
                      <td>
                        {user.globalRole === 'super_admin' ? (
                          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium text-brand-700">
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                            {GLOBAL_ROLE_LABELS.super_admin}
                          </span>
                        ) : (
                          <span className="text-[13px] text-ink-700">Staff</span>
                        )}
                      </td>
                      <td className="max-w-[280px]">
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
                      <td>
                        {user.status === 'inactive' ? (
                          <StatusPill label="Deactivated" tone="neutral" />
                        ) : user.mustChangePassword ? (
                          <span title={user.tempPasswordExpiresAt ? `Temporary password expires ${formatDateTime(user.tempPasswordExpiresAt)}` : undefined}>
                            <StatusPill label="Awaiting first sign-in" tone="warning" />
                          </span>
                        ) : (
                          <StatusPill label="Active" tone="success" />
                        )}
                      </td>
                      <td className="num whitespace-nowrap text-[13px] text-ink-600">{user.lastLoginAt ? formatDate(user.lastLoginAt) : 'Never'}</td>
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
                          {!isMe && user.status === 'active' ? (
                            <ActionButton
                              onClick={() => void reset(user)}
                              disabled={resetState.isLoading}
                              icon={<KeyRound className="h-3 w-3" aria-hidden />}
                              label="Send new password"
                            />
                          ) : null}
                          {!isMe ? (
                            <ActionButton
                              onClick={() => void toggleStatus(user)}
                              icon={<Power className="h-3 w-3" aria-hidden />}
                              label={user.status === 'active' ? 'Deactivate' : 'Reactivate'}
                              danger={user.status === 'active'}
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
        onClose={() => {
          setFormOpen(false);
          setEditing(undefined);
        }}
        onIssued={setIssued}
      />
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
}: {
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium transition disabled:opacity-50',
        danger ? 'text-danger hover:bg-danger/8' : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900'
      )}
    >
      {icon}
      {label}
    </button>
  );
}
