'use client';

import { useMemo, useState, type FormEvent } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowLeftRight, Link2, Pencil, Plus, Search } from 'lucide-react';
import { TransferStaffSchema, UpsertStaffSchema } from '@gla-canteen/shared';
import { formatDisplayDate } from '@gla-canteen/shared/design/tokens';
import { DataTable } from '@/components/patterns/data-table';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar, Switch } from '@/components/ui/controls';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { FormField } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type {
  StaffFiltersState,
  StaffModulePayload,
  StaffProfileRow,
  StaffTransferView,
} from '@/lib/staff/server';

interface StaffFormState {
  id?: string;
  employee_code: string;
  name: string;
  phone: string;
  designation: string;
  canteen_id: string;
  shift_id: string;
  user_id: string;
  joined_on: string;
  left_on: string;
  is_active: boolean;
}

export function StaffDirectorySection({
  data,
  filters,
  loading,
  onApplyFilters,
}: {
  data: StaffModulePayload;
  filters: StaffFiltersState;
  loading: boolean;
  onApplyFilters: (next: StaffFiltersState) => Promise<void>;
}) {
  const toast = useToast();
  const [searchInput, setSearchInput] = useState(filters.q);

  const [staffDialog, setStaffDialog] = useState<StaffFormState | null>(null);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [savingStaff, setSavingStaff] = useState(false);

  const [transferTarget, setTransferTarget] = useState<StaffProfileRow | null>(null);
  const [transfers, setTransfers] = useState<StaffTransferView[]>([]);
  const [loadingTransfers, setLoadingTransfers] = useState(false);
  const [toCanteenId, setToCanteenId] = useState('');
  const [effectiveOn, setEffectiveOn] = useState(data.serverBusinessDate);
  const [newShiftId, setNewShiftId] = useState('');
  const [transferring, setTransferring] = useState(false);

  function openCreateStaff() {
    setStaffError(null);
    setStaffDialog({
      employee_code: '',
      name: '',
      phone: '',
      designation: '',
      canteen_id: data.canteens[0]?.id ?? '',
      shift_id: data.shifts.find((s) => s.is_active)?.id ?? '',
      user_id: '',
      joined_on: data.serverBusinessDate,
      left_on: '',
      is_active: true,
    });
  }

  function openEditStaff(row: StaffProfileRow) {
    setStaffError(null);
    setStaffDialog({
      id: row.id,
      employee_code: row.employee_code,
      name: row.name,
      phone: row.phone ?? '',
      designation: row.designation ?? '',
      canteen_id: row.canteen_id,
      shift_id: row.shift_id ?? '',
      user_id: row.user_id ?? '',
      joined_on: row.joined_on,
      left_on: row.left_on ?? '',
      is_active: row.is_active,
    });
  }

  async function handleSaveStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!staffDialog) return;
    setStaffError(null);

    const parsed = UpsertStaffSchema.safeParse({
      id: staffDialog.id,
      employee_code: staffDialog.employee_code,
      name: staffDialog.name,
      phone: staffDialog.phone.trim() || null,
      designation: staffDialog.designation.trim() || null,
      canteen_id: staffDialog.canteen_id,
      shift_id: staffDialog.shift_id || null,
      user_id: staffDialog.user_id || null,
      joined_on: staffDialog.joined_on,
      left_on: staffDialog.left_on || null,
      is_active: staffDialog.is_active,
    });

    if (!parsed.success) {
      setStaffError(parsed.error.issues[0]?.message ?? 'Invalid staff details.');
      return;
    }

    setSavingStaff(true);
    try {
      const isEdit = Boolean(parsed.data.id);
      const res = await apiFetch(isEdit ? `/api/staff/${parsed.data.id}` : '/api/staff', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setStaffError(payload.error ?? 'Could not save staff record.');
        return;
      }

      toast.success(isEdit ? 'Staff profile updated' : 'Staff profile created', parsed.data.name);
      setStaffDialog(null);
      await onApplyFilters(filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        setStaffError('Network error while saving staff profile.');
      }
    } finally {
      setSavingStaff(false);
    }
  }

  async function openTransferDrawer(row: StaffProfileRow) {
    setTransferTarget(row);
    const otherCanteen = data.canteens.find((c) => c.id !== row.canteen_id);
    setToCanteenId(otherCanteen?.id ?? '');
    setEffectiveOn(data.serverBusinessDate);
    setNewShiftId(row.shift_id ?? '');
    setTransfers([]);
    setLoadingTransfers(true);

    try {
      const res = await apiFetch(`/api/staff/${row.id}/transfers`);
      const payload = (await res.json().catch(() => ({}))) as {
        transfers?: StaffTransferView[];
        error?: string;
      };
      if (!res.ok) {
        toast.error('Failed loading transfer history', payload.error);
        return;
      }
      setTransfers(payload.transfers ?? []);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Could not load transfer history.');
      }
    } finally {
      setLoadingTransfers(false);
    }
  }

  async function handleConfirmTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!transferTarget) return;

    const parsed = TransferStaffSchema.safeParse({
      staff_id: transferTarget.id,
      to_canteen_id: toCanteenId,
      effective_on: effectiveOn,
      new_shift_id: newShiftId || null,
    });
    if (!parsed.success) {
      toast.error('Invalid transfer', parsed.error.issues[0]?.message);
      return;
    }

    setTransferring(true);
    try {
      const res = await apiFetch(`/api/staff/${transferTarget.id}/transfers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error('Transfer failed', payload.error);
        return;
      }

      toast.success('Staff transferred', `${transferTarget.name} moved successfully.`);
      setTransferTarget(null);
      await onApplyFilters(filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Transfer failed', 'Network error.');
      }
    } finally {
      setTransferring(false);
    }
  }

  const columns = useMemo<ColumnDef<StaffProfileRow, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Employee',
        cell: ({ row }) => {
          const st = row.original;
          return (
            <div className={`flex items-center gap-2.5 ${!st.is_active ? 'opacity-60' : ''}`}>
              <Avatar name={st.name} size="sm" />
              <div className="min-w-0">
                <p className="truncate font-medium text-ink-primary">
                  <span className="font-mono text-caption text-ink-muted">{st.employee_code}</span>{' '}
                  &middot; {st.name}
                </p>
                <p className="truncate text-caption text-ink-muted">
                  {st.designation ?? 'Staff'}
                  {st.phone ? ` · ${st.phone}` : ''}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'canteen_name',
        header: 'Canteen & Shift',
        cell: ({ row }) => (
          <div>
            <p className="text-small text-ink-primary">{row.original.canteen_name}</p>
            <p className="text-caption text-ink-muted">
              {row.original.shift_name
                ? `${row.original.shift_name} (${row.original.shift_window})`
                : 'No shift assigned'}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'joined_on',
        header: 'Dates',
        cell: ({ row }) => (
          <div className="text-caption tabular-nums whitespace-nowrap">
            <p className="text-ink-secondary">
              Joined: {formatDisplayDate(row.original.joined_on) || row.original.joined_on}
            </p>
            {row.original.left_on ? (
              <p className="text-status-danger-text">
                Left: {formatDisplayDate(row.original.left_on) || row.original.left_on}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: 'linked_username',
        header: 'App User',
        cell: ({ row }) =>
          row.original.linked_username ? (
            <Badge variant="outline" className="gap-1 font-mono">
              <Link2 className="size-3" aria-hidden="true" />
              <span>@{row.original.linked_username}</span>
            </Badge>
          ) : (
            <span className="text-caption text-ink-muted">Not linked</span>
          ),
      },
      {
        accessorKey: 'is_active',
        header: 'Status',
        cell: ({ row }) => <StatusBadge status={row.original.is_active ? 'active' : 'inactive'} />,
      },
      {
        id: 'actions',
        header: 'Actions',
        meta: { align: 'right' },
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void openTransferDrawer(row.original)}
            >
              <ArrowLeftRight className="size-3.5" aria-hidden="true" />
              <span>Transfers</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => openEditStaff(row.original)}
            >
              <Pencil className="size-3.5" aria-hidden="true" />
              <span>Edit</span>
            </Button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.canteens, data.serverBusinessDate],
  );

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Staff Directory</CardTitle>
              <CardDescription>
                Manage employee codes, canteen assignments, shift links, and app user bindings.
              </CardDescription>
            </div>
            <Button type="button" onClick={openCreateStaff}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Add Staff</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onApplyFilters({ ...filters, q: searchInput.trim(), page: 1 });
            }}
            className="grid gap-2.5 md:grid-cols-4"
          >
            <div className="md:col-span-2">
              <Input
                leadingIcon={<Search className="size-4" />}
                placeholder="Search code, name, designation, or @username..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>

            <Select
              aria-label="Filter staff by canteen"
              value={filters.canteenId}
              onChange={(e) =>
                void onApplyFilters({ ...filters, canteenId: e.target.value, page: 1 })
              }
            >
              <option value="all">All canteens</option>
              {data.canteens.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>

            <div className="flex gap-2">
              <Select
                aria-label="Filter staff by status"
                value={filters.status}
                onChange={(e) =>
                  void onApplyFilters({
                    ...filters,
                    status: e.target.value as StaffFiltersState['status'],
                    page: 1,
                  })
                }
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive / Left</option>
              </Select>
              <Button type="submit" variant="secondary" loading={loading}>
                Apply
              </Button>
            </div>
          </form>

          <DataTable
            data={data.staffPage.items}
            columns={columns}
            getRowId={(r) => r.id}
            showSearch={false}
            loading={loading}
            pagination={data.staffPage.pagination}
            onPageChange={(nextPage) => void onApplyFilters({ ...filters, page: nextPage })}
            onRowClick={openEditStaff}
            emptyTitle="No matching staff"
            emptyDescription="No staff profiles match your search or canteen filter."
          />
        </CardContent>
      </Card>

      {/* Add / Edit Staff Drawer */}
      <Drawer
        open={Boolean(staffDialog)}
        onOpenChange={(open) => !open && setStaffDialog(null)}
        title={staffDialog?.id ? 'Edit Staff Profile' : 'Add Staff Profile'}
        description="Configure canteen assignment, shift, dates, and optional link to an app user."
        widthClass="max-w-lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setStaffDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" form="staff-profile-form" loading={savingStaff}>
              {staffDialog?.id ? 'Save Changes' : 'Create Staff'}
            </Button>
          </div>
        }
      >
        {staffDialog ? (
          <form id="staff-profile-form" onSubmit={handleSaveStaff} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Employee Code" htmlFor="staff_code" required>
                <Input
                  id="staff_code"
                  placeholder="EMP-105"
                  value={staffDialog.employee_code}
                  onChange={(e) =>
                    setStaffDialog((p) => (p ? { ...p, employee_code: e.target.value } : p))
                  }
                  required
                />
              </FormField>
              <FormField label="Full Name" htmlFor="staff_name" required>
                <Input
                  id="staff_name"
                  value={staffDialog.name}
                  onChange={(e) => setStaffDialog((p) => (p ? { ...p, name: e.target.value } : p))}
                  required
                />
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Designation" htmlFor="staff_designation">
                <Input
                  id="staff_designation"
                  placeholder="Cook / Counter Cashier"
                  value={staffDialog.designation}
                  onChange={(e) =>
                    setStaffDialog((p) => (p ? { ...p, designation: e.target.value } : p))
                  }
                />
              </FormField>
              <FormField label="Phone" htmlFor="staff_phone">
                <Input
                  id="staff_phone"
                  value={staffDialog.phone}
                  onChange={(e) => setStaffDialog((p) => (p ? { ...p, phone: e.target.value } : p))}
                />
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Canteen" htmlFor="staff_canteen" required>
                <Select
                  id="staff_canteen"
                  value={staffDialog.canteen_id}
                  onChange={(e) =>
                    setStaffDialog((p) => (p ? { ...p, canteen_id: e.target.value } : p))
                  }
                >
                  {data.canteens.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Shift" htmlFor="staff_shift">
                <Select
                  id="staff_shift"
                  value={staffDialog.shift_id}
                  onChange={(e) =>
                    setStaffDialog((p) => (p ? { ...p, shift_id: e.target.value } : p))
                  }
                >
                  <option value="">No shift assigned</option>
                  {data.shifts.map((sh) => (
                    <option key={sh.id} value={sh.id}>
                      {sh.name} ({sh.start_time.slice(0, 5)}–{sh.end_time.slice(0, 5)})
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Joined On" htmlFor="staff_joined" required>
                <DatePicker
                  id="staff_joined"
                  value={staffDialog.joined_on}
                  onChange={(val) => setStaffDialog((p) => (p ? { ...p, joined_on: val } : p))}
                />
              </FormField>
              <FormField label="Left On (Optional)" htmlFor="staff_left">
                <DatePicker
                  id="staff_left"
                  value={staffDialog.left_on}
                  onChange={(val) => setStaffDialog((p) => (p ? { ...p, left_on: val } : p))}
                />
              </FormField>
            </div>

            <FormField label="Link to App User (Optional)" htmlFor="staff_user_link">
              <Select
                id="staff_user_link"
                value={staffDialog.user_id}
                onChange={(e) => setStaffDialog((p) => (p ? { ...p, user_id: e.target.value } : p))}
              >
                <option value="">No linked app account</option>
                {data.appUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    @{u.username} — {u.name} ({u.role})
                  </option>
                ))}
              </Select>
            </FormField>

            <div className="flex items-center justify-between rounded-ds-md border border-hairline px-3 py-2.5">
              <span className="text-body font-medium text-ink-primary">Staff Active</span>
              <Switch
                checked={staffDialog.is_active}
                onCheckedChange={(checked) =>
                  setStaffDialog((p) => (p ? { ...p, is_active: checked } : p))
                }
              />
            </div>

            {staffError ? <p className="text-small text-status-danger-text">{staffError}</p> : null}
          </form>
        ) : null}
      </Drawer>

      {/* Transfer Drawer */}
      <Drawer
        open={Boolean(transferTarget)}
        onOpenChange={(open) => !open && setTransferTarget(null)}
        title={
          transferTarget
            ? `Transfers · ${transferTarget.name} (${transferTarget.employee_code})`
            : 'Transfers'
        }
        description={transferTarget ? `Current canteen: ${transferTarget.canteen_name}` : undefined}
        widthClass="max-w-xl"
      >
        <div className="space-y-6">
          <form
            onSubmit={handleConfirmTransfer}
            className="bg-surface space-y-3 rounded-ds-md border border-hairline p-4"
          >
            <p className="text-caption font-semibold uppercase text-ink-secondary">
              Initiate Transfer
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Destination Canteen" htmlFor="transfer_to_canteen" required>
                <Select
                  id="transfer_to_canteen"
                  value={toCanteenId}
                  onChange={(e) => setToCanteenId(e.target.value)}
                  required
                >
                  {data.canteens
                    .filter((c) => c.id !== transferTarget?.canteen_id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </Select>
              </FormField>

              <FormField label="Effective Date" htmlFor="transfer_effective_on" required>
                <DatePicker
                  id="transfer_effective_on"
                  value={effectiveOn}
                  onChange={setEffectiveOn}
                />
              </FormField>

              <FormField label="New Shift (Optional)" htmlFor="transfer_shift">
                <Select
                  id="transfer_shift"
                  value={newShiftId}
                  onChange={(e) => setNewShiftId(e.target.value)}
                >
                  <option value="">Keep current shift</option>
                  {data.shifts.map((sh) => (
                    <option key={sh.id} value={sh.id}>
                      {sh.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={transferring} disabled={!toCanteenId}>
                <ArrowLeftRight className="size-3.5" aria-hidden="true" />
                <span>{transferring ? 'Transferring...' : 'Transfer Staff'}</span>
              </Button>
            </div>
          </form>

          <div>
            <p className="text-caption mb-2 font-semibold uppercase text-ink-secondary">
              Transfer History
            </p>
            {loadingTransfers ? (
              <p className="text-small text-ink-muted">Loading transfer history...</p>
            ) : transfers.length === 0 ? (
              <p className="rounded-ds-md border border-hairline py-6 text-center text-small text-ink-muted">
                No transfers recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-ds-md border border-hairline">
                <table className="w-full text-left text-small">
                  <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2 font-medium">Effective On</th>
                      <th className="px-3 py-2 font-medium">From</th>
                      <th className="px-3 py-2 font-medium">To</th>
                      <th className="px-3 py-2 font-medium">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {transfers.map((tr) => (
                      <tr key={tr.id}>
                        <td className="px-3 py-2 tabular-nums">
                          {formatDisplayDate(tr.effective_on) || tr.effective_on}
                        </td>
                        <td className="px-3 py-2 text-ink-secondary">
                          {tr.from_canteen_name ?? 'Initial'}
                        </td>
                        <td className="px-3 py-2 font-medium text-ink-primary">
                          {tr.to_canteen_name}
                        </td>
                        <td className="px-3 py-2 text-ink-muted">{tr.created_by_label ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </Drawer>
    </>
  );
}
