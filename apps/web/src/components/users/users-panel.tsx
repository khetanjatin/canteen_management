'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import { KeyRound, Pencil, Plus, Power } from 'lucide-react';
import {
  CreateUserSchema,
  PasswordSchema,
  UpdateUserProfileSchema,
  type UserRole,
} from '@gla-canteen/shared';
import { useAuth } from '@/components/auth/auth-provider';
import { DataTable } from '@/components/patterns/data-table';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, CopyableId, Switch } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { FormField, PageHeader } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type {
  UserDirectoryRow,
  UsersFilterState,
  UsersListResponse,
} from '@/lib/master-data/users';

interface CreateUserFormState {
  username: string;
  name: string;
  password: string;
  role: UserRole;
  canteen_id: string;
}

interface EditUserFormState {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  canteen_id: string;
  is_active: boolean;
}

const EMPTY_CREATE: CreateUserFormState = {
  username: '',
  name: '',
  password: '',
  role: 'manager',
  canteen_id: '',
};

function buildUsersUrl(filters: UsersFilterState, baseOnly = false): string {
  const params = new URLSearchParams();
  if (filters.page > 1) params.set('page', String(filters.page));
  if (filters.pageSize !== 10) params.set('pageSize', String(filters.pageSize));
  if (filters.q) params.set('q', filters.q);
  if (filters.role !== 'all') params.set('role', filters.role);
  if (filters.status !== 'all') params.set('status', filters.status);
  if (filters.canteenId !== 'all') params.set('canteenId', filters.canteenId);
  const qs = params.toString();
  const prefix = baseOnly ? '/users' : '/api/users';
  return qs ? `${prefix}?${qs}` : prefix;
}

export function UsersPanel({ initialData }: { initialData: UsersListResponse }) {
  const { profile: currentAdmin } = useAuth();
  const router = useRouter();
  const toast = useToast();

  const [listData, setListData] = useState<UsersListResponse>(initialData);
  const [searchInput, setSearchInput] = useState(initialData.filters.q);
  const [filters, setFilters] = useState<UsersFilterState>(initialData.filters);
  const [loadingList, setLoadingList] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateUserFormState>(EMPTY_CREATE);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [editForm, setEditForm] = useState<EditUserFormState | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [toggleTarget, setToggleTarget] = useState<UserDirectoryRow | null>(null);
  const [toggling, setToggling] = useState(false);

  const [resetTarget, setResetTarget] = useState<UserDirectoryRow | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const canteenMap = new Map(listData.canteens.map((c) => [c.id, c.name]));

  async function fetchUsers(nextFilters: UsersFilterState) {
    setFilters(nextFilters);
    router.replace(buildUsersUrl(nextFilters, true), { scroll: false });
    setLoadingList(true);
    try {
      const response = await apiFetch(buildUsersUrl(nextFilters));
      const payload = (await response.json().catch(() => ({}))) as UsersListResponse & {
        error?: string;
      };
      if (!response.ok) {
        toast.error('Failed to load users', payload.error);
        return;
      }
      setListData(payload);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Could not refresh users list.');
      }
    } finally {
      setLoadingList(false);
    }
  }

  async function handleCreateUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    const parsed = CreateUserSchema.safeParse({
      username: createForm.username,
      name: createForm.name,
      password: createForm.password,
      role: createForm.role,
      canteen_id: createForm.canteen_id || null,
    });
    if (!parsed.success) {
      setCreateError(parsed.error.issues[0]?.message ?? 'Invalid user details.');
      return;
    }

    const previousSnapshot = listData;
    const optimisticRow: UserDirectoryRow = {
      id: `optimistic-${Date.now()}`,
      username: parsed.data.username,
      name: parsed.data.name,
      role: parsed.data.role,
      canteen_id: parsed.data.canteen_id ?? null,
      canteen_name: parsed.data.canteen_id
        ? (canteenMap.get(parsed.data.canteen_id) ?? null)
        : null,
      is_active: true,
      created_at: new Date().toISOString(),
    };

    setListData((prev) => ({
      ...prev,
      items: [optimisticRow, ...prev.items].slice(0, prev.filters.pageSize),
      pagination: { ...prev.pagination, total: prev.pagination.total + 1 },
    }));
    setCreating(true);
    setCreateOpen(false);
    try {
      const response = await apiFetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        user?: { username: string };
        error?: string;
      };
      if (!response.ok) {
        setListData(previousSnapshot);
        toast.error('Could not create user', payload.error ?? 'Edge Function rejected request.');
        return;
      }
      toast.success('User created', `@${payload.user?.username ?? parsed.data.username}`);
      setCreateForm(EMPTY_CREATE);
      await fetchUsers(filters);
    } catch (err) {
      setListData(previousSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Could not create user', 'Network request failed.');
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editForm) return;
    setEditError(null);
    const parsed = UpdateUserProfileSchema.safeParse({
      name: editForm.name,
      role: editForm.role,
      canteen_id: editForm.canteen_id || null,
      is_active: editForm.is_active,
    });
    if (!parsed.success) {
      setEditError(parsed.error.issues[0]?.message ?? 'Invalid profile update.');
      return;
    }

    const targetId = editForm.id;
    const targetUsername = editForm.username;
    const previousSnapshot = listData;

    setListData((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === targetId
          ? {
              ...item,
              name: parsed.data.name,
              role: parsed.data.role,
              canteen_id: parsed.data.canteen_id ?? null,
              canteen_name: parsed.data.canteen_id
                ? (canteenMap.get(parsed.data.canteen_id) ?? null)
                : null,
              is_active: parsed.data.is_active,
            }
          : item,
      ),
    }));
    setSavingEdit(true);
    setEditForm(null);
    try {
      const response = await apiFetch(`/api/users/${targetId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setListData(previousSnapshot);
        toast.error('Could not update user', payload.error);
        return;
      }
      toast.success('User updated', `@${targetUsername}`);
      await fetchUsers(filters);
    } catch (err) {
      setListData(previousSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Could not update user', 'Network error.');
      }
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleConfirmToggleActive() {
    if (!toggleTarget) return;
    const target = toggleTarget;
    const nextActive = !target.is_active;
    const previousSnapshot = listData;

    setListData((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === target.id ? { ...item, is_active: nextActive } : item,
      ),
    }));
    setToggleTarget(null);
    setToggling(true);
    try {
      const response = await apiFetch(`/api/users/${target.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: target.name,
          role: target.role,
          canteen_id: target.canteen_id,
          is_active: nextActive,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setListData(previousSnapshot);
        toast.error('Status change failed', payload.error);
        return;
      }
      toast.success(nextActive ? 'User activated' : 'User deactivated', `@${target.username}`);
      await fetchUsers(filters);
    } catch (err) {
      setListData(previousSnapshot);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Status change failed', 'Network error.');
      }
    } finally {
      setToggling(false);
    }
  }

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    if (newPassword !== confirmPassword) {
      setResetError('Passwords do not match.');
      return;
    }
    const parsed = PasswordSchema.safeParse(newPassword);
    if (!parsed.success) {
      setResetError(parsed.error.issues[0]?.message ?? 'Invalid password.');
      return;
    }

    setResetting(true);
    try {
      const response = await apiFetch(`/api/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ new_password: parsed.data }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setResetError(payload.error ?? 'Failed to reset password.');
        return;
      }
      toast.success('Password reset', `Updated credentials for @${resetTarget.username}.`);
      setResetTarget(null);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        setResetError('Unable to contact password reset service.');
      }
    } finally {
      setResetting(false);
    }
  }

  const columns: ColumnDef<UserDirectoryRow, unknown>[] = [
    {
      accessorKey: 'name',
      header: 'User',
      cell: ({ row }) => {
        const u = row.original;
        return (
          <div className="flex items-center gap-2.5">
            <Avatar name={u.name} size="sm" />
            <div>
              <div className="flex items-center gap-1.5 font-medium text-ink-primary">
                <span>{u.name}</span>
                <CopyableId value={u.id} />
              </div>
              <div className="font-mono text-caption text-ink-muted">@{u.username}</div>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: 'role',
      header: 'Role',
      cell: ({ row }) => (
        <Badge variant={row.original.role === 'super_admin' ? 'accent' : 'secondary'}>
          {row.original.role}
        </Badge>
      ),
    },
    {
      accessorKey: 'canteen_name',
      header: 'Assigned Canteen',
      cell: ({ row }) => row.original.canteen_name ?? 'All / Unassigned',
    },
    {
      accessorKey: 'is_active',
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} />,
    },
    {
      id: 'actions',
      header: 'Actions',
      enableSorting: false,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const user = row.original;
        const isSelf = user.id === currentAdmin.id;
        return (
          <div
            className="inline-flex flex-wrap justify-end gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={savingEdit}
              onClick={() => {
                setEditError(null);
                setEditForm({
                  id: user.id,
                  username: user.username,
                  name: user.name,
                  role: user.role,
                  canteen_id: user.canteen_id ?? '',
                  is_active: user.is_active,
                });
              }}
            >
              <Pencil className="size-3.5" aria-hidden="true" />
              <span>Edit</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setNewPassword('');
                setConfirmPassword('');
                setResetError(null);
                setResetTarget(user);
              }}
            >
              <KeyRound className="size-3.5" aria-hidden="true" />
              <span>Reset</span>
            </Button>
            <Button
              type="button"
              variant={user.is_active ? 'danger' : 'outline'}
              size="sm"
              disabled={isSelf || toggling}
              onClick={() => setToggleTarget(user)}
            >
              <Power className="size-3.5" aria-hidden="true" />
              <span>{user.is_active ? 'Deactivate' : 'Activate'}</span>
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Provision accounts atomically, assign roles and canteens, and reset passwords. Accounts are never hard-deleted."
        actions={
          <Button
            type="button"
            size="sm"
            disabled={creating}
            onClick={() => {
              setCreateForm(EMPTY_CREATE);
              setCreateError(null);
              setCreateOpen(true);
            }}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>New User</span>
          </Button>
        }
      />

      <DataTable
        data={listData.items}
        columns={columns}
        getRowId={(r) => r.id}
        loading={loadingList}
        emptyTitle="No user accounts found"
        emptyDescription="Adjust filters or create a new user account."
        searchPlaceholder="Search username or name…"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        pagination={listData.pagination}
        onPageChange={(nextPage) => void fetchUsers({ ...filters, page: nextPage })}
        onRowClick={(u) => {
          setEditError(null);
          setEditForm({
            id: u.id,
            username: u.username,
            name: u.name,
            role: u.role,
            canteen_id: u.canteen_id ?? '',
            is_active: u.is_active,
          });
        }}
        toolbarLeft={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-32">
              <Select
                aria-label="Filter by role"
                value={filters.role}
                onChange={(e) =>
                  void fetchUsers({
                    ...filters,
                    role: e.target.value as UsersFilterState['role'],
                    page: 1,
                  })
                }
              >
                <option value="all">All roles</option>
                <option value="manager">Manager</option>
                <option value="admin">Admin</option>
                <option value="super_admin">Super Admin</option>
              </Select>
            </div>
            <div className="w-36">
              <Select
                aria-label="Filter by canteen"
                value={filters.canteenId}
                onChange={(e) =>
                  void fetchUsers({ ...filters, canteenId: e.target.value, page: 1 })
                }
              >
                <option value="all">All canteens</option>
                {listData.canteens.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-32">
              <Select
                aria-label="Filter by account status"
                value={filters.status}
                onChange={(e) =>
                  void fetchUsers({
                    ...filters,
                    status: e.target.value as UsersFilterState['status'],
                    page: 1,
                  })
                }
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void fetchUsers({ ...filters, q: searchInput.trim(), page: 1 })}
            >
              Search
            </Button>
          </div>
        }
      />

      {/* Create User Drawer */}
      <Drawer
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Create User"
        description="Provision a login account atomically via create-user Edge Function."
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-user-form" size="sm" loading={creating}>
              Create Account
            </Button>
          </>
        }
      >
        <form id="create-user-form" onSubmit={handleCreateUser} className="space-y-4">
          <FormField label="Username" htmlFor="create_username" required>
            <Input
              id="create_username"
              placeholder="e.g. hostel_mgr"
              value={createForm.username}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, username: e.target.value }))}
              required
            />
          </FormField>
          <FormField label="Full Name" htmlFor="create_name" required>
            <Input
              id="create_name"
              placeholder="e.g. Ramesh Kumar"
              value={createForm.name}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, name: e.target.value }))}
              required
            />
          </FormField>
          <FormField label="Initial Password (min 8 chars)" htmlFor="create_password" required>
            <Input
              id="create_password"
              type="password"
              autoComplete="new-password"
              value={createForm.password}
              onChange={(e) => setCreateForm((prev) => ({ ...prev, password: e.target.value }))}
              required
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Role" htmlFor="create_role">
              <Select
                id="create_role"
                value={createForm.role}
                onChange={(e) =>
                  setCreateForm((prev) => ({ ...prev, role: e.target.value as UserRole }))
                }
              >
                <option value="manager">Manager</option>
                <option value="admin">Admin</option>
                <option value="super_admin">Super Admin</option>
              </Select>
            </FormField>
            <FormField label="Assigned Canteen" htmlFor="create_canteen">
              <Select
                id="create_canteen"
                value={createForm.canteen_id}
                onChange={(e) => setCreateForm((prev) => ({ ...prev, canteen_id: e.target.value }))}
              >
                <option value="">None / Global</option>
                {listData.canteens.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          {createError ? <p className="text-small text-status-danger-text">{createError}</p> : null}
        </form>
      </Drawer>

      {/* Edit User Drawer */}
      <Drawer
        open={Boolean(editForm)}
        onOpenChange={(open) => !open && setEditForm(null)}
        title={`Edit User — @${editForm?.username ?? ''}`}
        description="Update full name, role, canteen assignment, or activation state."
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setEditForm(null)}>
              Cancel
            </Button>
            <Button type="submit" form="edit-user-form" size="sm" loading={savingEdit}>
              Save Changes
            </Button>
          </>
        }
      >
        {editForm ? (
          <form id="edit-user-form" onSubmit={handleSaveEdit} className="space-y-4">
            <FormField label="Full Name" htmlFor="edit_name" required>
              <Input
                id="edit_name"
                value={editForm.name}
                onChange={(e) =>
                  setEditForm((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                }
                required
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Role" htmlFor="edit_role">
                <Select
                  id="edit_role"
                  value={editForm.role}
                  disabled={editForm.id === currentAdmin.id}
                  onChange={(e) =>
                    setEditForm((prev) =>
                      prev ? { ...prev, role: e.target.value as UserRole } : prev,
                    )
                  }
                >
                  <option value="manager">Manager</option>
                  <option value="admin">Admin</option>
                  <option value="super_admin">Super Admin</option>
                </Select>
              </FormField>
              <FormField label="Assigned Canteen" htmlFor="edit_canteen">
                <Select
                  id="edit_canteen"
                  value={editForm.canteen_id}
                  onChange={(e) =>
                    setEditForm((prev) => (prev ? { ...prev, canteen_id: e.target.value } : prev))
                  }
                >
                  <option value="">None / Global</option>
                  {listData.canteens.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            <div className="flex items-center justify-between rounded-ds border border-hairline p-3">
              <span className="text-body-strong text-ink-primary">Account Active</span>
              <Switch
                disabled={editForm.id === currentAdmin.id}
                checked={editForm.is_active}
                onCheckedChange={(v) =>
                  setEditForm((prev) => (prev ? { ...prev, is_active: v } : prev))
                }
              />
            </div>
            {editError ? <p className="text-small text-status-danger-text">{editError}</p> : null}
          </form>
        ) : null}
      </Drawer>

      {/* Activate / Deactivate Confirmation */}
      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onOpenChange={(open) => !open && setToggleTarget(null)}
        title={toggleTarget?.is_active ? 'Deactivate User' : 'Activate User'}
        description={
          toggleTarget?.is_active
            ? `Deactivating @${toggleTarget.username} blocks sign-in while preserving audit and payroll records.`
            : `Reactivate @${toggleTarget?.username ?? ''} so they can sign in again?`
        }
        confirmLabel={toggleTarget?.is_active ? 'Deactivate' : 'Activate'}
        variant={toggleTarget?.is_active ? 'danger' : 'default'}
        loading={toggling}
        onConfirm={handleConfirmToggleActive}
      />

      {/* Reset Password Drawer */}
      <Drawer
        open={Boolean(resetTarget)}
        onOpenChange={(open) => !open && setResetTarget(null)}
        title={`Reset Password — @${resetTarget?.username ?? ''}`}
        description={`Set a new password for ${resetTarget?.name ?? ''}.`}
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setResetTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="reset-pw-form" size="sm" loading={resetting}>
              Reset Password
            </Button>
          </>
        }
      >
        <form id="reset-pw-form" onSubmit={handleResetPassword} className="space-y-4">
          <FormField label="New Password (min 8 chars)" htmlFor="reset_new_password" required>
            <Input
              id="reset_new_password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Confirm Password" htmlFor="reset_confirm_password" required>
            <Input
              id="reset_confirm_password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </FormField>
          {resetError ? <p className="text-small text-status-danger-text">{resetError}</p> : null}
        </form>
      </Drawer>
    </div>
  );
}
