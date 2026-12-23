'use client';

import { useState, type FormEvent } from 'react';
import { Layers, Pencil, Plus } from 'lucide-react';
import {
  BulkAllocateLeaveSchema,
  UpsertLeaveAllocationSchema,
  UpsertLeaveTypeSchema,
} from '@gla-canteen/shared';
import { useAuth } from '@/components/auth/auth-provider';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { FormField } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type {
  LeaveBalanceStaffRow,
  StaffFiltersState,
  StaffModulePayload,
} from '@/lib/staff/server';

interface LeaveTypeForm {
  id?: string;
  name: string;
  is_paid: boolean;
  annual_quota: string;
  is_active: boolean;
}

export function LeaveManagementSection({
  data,
  filters,
  onApplyFilters,
}: {
  data: StaffModulePayload;
  filters: StaffFiltersState;
  onApplyFilters: (next: StaffFiltersState) => Promise<void>;
}) {
  const { profile } = useAuth();
  const toast = useToast();
  const isSuperAdmin = profile.role === 'super_admin';

  const [ltDialog, setLtDialog] = useState<LeaveTypeForm | null>(null);
  const [savingLt, setSavingLt] = useState(false);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkYear, setBulkYear] = useState(String(filters.leaveYear));
  const [bulkCanteenId, setBulkCanteenId] = useState<string>('all');
  const [bulkOverwrite, setBulkOverwrite] = useState(false);
  const [bulking, setBulking] = useState(false);

  const [editAlloc, setEditAlloc] = useState<{
    staff: LeaveBalanceStaffRow;
    leaveTypeId: string;
    leaveTypeName: string;
    days: string;
  } | null>(null);
  const [savingAlloc, setSavingAlloc] = useState(false);

  async function handleSaveLeaveType(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ltDialog) return;

    const parsed = UpsertLeaveTypeSchema.safeParse({
      id: ltDialog.id,
      name: ltDialog.name,
      is_paid: ltDialog.is_paid,
      annual_quota: Number(ltDialog.annual_quota),
      is_active: ltDialog.is_active,
    });
    if (!parsed.success) {
      toast.error('Invalid leave type', parsed.error.issues[0]?.message);
      return;
    }

    setSavingLt(true);
    try {
      const isEdit = Boolean(parsed.data.id);
      const res = await apiFetch(
        isEdit ? `/api/staff/leave-types/${parsed.data.id}` : '/api/staff/leave-types',
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed.data),
        },
      );
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error('Failed saving leave type', payload.error);
        return;
      }
      toast.success(isEdit ? 'Leave type updated' : 'Leave type created', parsed.data.name);
      setLtDialog(null);
      await onApplyFilters(filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Failed saving leave type', 'Network error.');
      }
    } finally {
      setSavingLt(false);
    }
  }

  async function handleBulkAllocate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = BulkAllocateLeaveSchema.safeParse({
      year: Number(bulkYear),
      canteen_id: bulkCanteenId === 'all' ? null : bulkCanteenId,
      overwrite: bulkOverwrite,
    });
    if (!parsed.success) {
      toast.error('Invalid bulk allocation input', parsed.error.issues[0]?.message);
      return;
    }

    setBulking(true);
    try {
      const res = await apiFetch('/api/staff/leave-allocations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'bulk', ...parsed.data }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        affected_rows?: number;
        error?: string;
      };
      if (!res.ok) {
        toast.error('Bulk allocation failed', payload.error);
        return;
      }
      toast.success(
        `Allocated ${parsed.data.year} quotas`,
        `Updated/created ${payload.affected_rows ?? 0} allocation entries.`,
      );
      setBulkOpen(false);
      await onApplyFilters({ ...filters, leaveYear: parsed.data.year });
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Bulk allocation failed', 'Network error.');
      }
    } finally {
      setBulking(false);
    }
  }

  async function handleSaveSingleAlloc(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editAlloc) return;

    const parsed = UpsertLeaveAllocationSchema.safeParse({
      staff_id: editAlloc.staff.staff_id,
      leave_type_id: editAlloc.leaveTypeId,
      year: filters.leaveYear,
      days: Number(editAlloc.days),
    });
    if (!parsed.success) {
      toast.error('Invalid allocation days', parsed.error.issues[0]?.message);
      return;
    }

    setSavingAlloc(true);
    try {
      const res = await apiFetch('/api/staff/leave-allocations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error('Failed saving allocation', payload.error);
        return;
      }
      toast.success('Allocation updated', `${editAlloc.staff.name} · ${editAlloc.leaveTypeName}`);
      setEditAlloc(null);
      await onApplyFilters(filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Failed saving allocation', 'Network error.');
      }
    } finally {
      setSavingAlloc(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Leave Types */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Leave Types</CardTitle>
              <CardDescription>
                Configure paid vs unpaid leave types and default annual quotas.
              </CardDescription>
            </div>
            {isSuperAdmin ? (
              <Button
                type="button"
                onClick={() =>
                  setLtDialog({ name: '', is_paid: true, annual_quota: '12', is_active: true })
                }
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>Add Leave Type</span>
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-ds-md border border-hairline">
            <table className="w-full text-left text-small">
              <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Leave Type</th>
                  <th className="px-3 py-2.5 font-medium">Paid</th>
                  <th className="px-3 py-2.5 text-right font-medium">Default Annual Quota</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  {isSuperAdmin ? (
                    <th className="px-3 py-2.5 text-right font-medium">Actions</th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {data.leaveTypes.map((lt) => (
                  <tr key={lt.id}>
                    <td className="px-3 py-2.5 font-medium text-ink-primary">{lt.name}</td>
                    <td className="px-3 py-2.5">
                      <Badge variant={lt.is_paid ? 'accent' : 'outline'}>
                        {lt.is_paid ? 'Paid' : 'Unpaid'}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-ink-primary">
                      {lt.annual_quota} days
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={lt.is_active ? 'active' : 'inactive'} />
                    </td>
                    {isSuperAdmin ? (
                      <td className="px-3 py-2.5 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setLtDialog({
                              id: lt.id,
                              name: lt.name,
                              is_paid: lt.is_paid,
                              annual_quota: String(lt.annual_quota),
                              is_active: lt.is_active,
                            })
                          }
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Yearly Allocations & Leave Balances */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle>Staff Leave Balances ({filters.leaveYear})</CardTitle>
              <CardDescription>
                Allocated / Used / Remaining leave days. Click any badge cell to adjust a staff
                member&rsquo;s yearly quota.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="number"
                aria-label="Leave balance year"
                className="w-28 tabular-nums"
                min={2000}
                max={2100}
                value={filters.leaveYear}
                onChange={(e) => {
                  const yr = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(yr) && yr >= 2000 && yr <= 2100) {
                    void onApplyFilters({ ...filters, leaveYear: yr });
                  }
                }}
              />
              <Button
                type="button"
                onClick={() => {
                  setBulkYear(String(filters.leaveYear));
                  setBulkCanteenId(filters.canteenId);
                  setBulkOpen(true);
                }}
              >
                <Layers className="size-4" aria-hidden="true" />
                <span>Bulk Allocate Year</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-ds-md border border-hairline">
            <table className="w-full text-left text-small">
              <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Staff</th>
                  <th className="px-3 py-2.5 font-medium">Canteen</th>
                  {data.leaveTypes.map((lt) => (
                    <th key={lt.id} className="px-3 py-2.5 font-medium">
                      {lt.name} (Alloc / Used / Rem)
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {data.leaveBalances.length === 0 ? (
                  <tr>
                    <td
                      colSpan={2 + data.leaveTypes.length}
                      className="px-3 py-8 text-center text-ink-muted"
                    >
                      No staff found for leave balances.
                    </td>
                  </tr>
                ) : (
                  data.leaveBalances.map((row) => (
                    <tr key={row.staff_id} className={!row.is_active ? 'opacity-60' : undefined}>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-ink-primary">{row.name}</p>
                        <p className="font-mono text-caption text-ink-muted">{row.employee_code}</p>
                      </td>
                      <td className="px-3 py-2.5 text-caption text-ink-secondary">
                        {row.canteen_name}
                      </td>
                      {data.leaveTypes.map((lt) => {
                        const bal = row.balances[lt.id] ?? {
                          allocated: 0,
                          used: 0,
                          remaining: 0,
                          hasAllocationRow: false,
                        };
                        return (
                          <td key={lt.id} className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setEditAlloc({
                                  staff: row,
                                  leaveTypeId: lt.id,
                                  leaveTypeName: lt.name,
                                  days: String(
                                    bal.hasAllocationRow ? bal.allocated : lt.annual_quota,
                                  ),
                                })
                              }
                              className="hover:bg-subtle inline-flex items-center gap-1.5 rounded-ds border border-hairline px-2 py-1 text-caption tabular-nums transition-colors duration-fast"
                            >
                              <span>{bal.allocated}</span>
                              <span className="text-ink-muted">/</span>
                              <span>{bal.used}</span>
                              <span className="text-ink-muted">/</span>
                              <span
                                className={`font-semibold ${bal.remaining < 0 ? 'text-status-danger-text' : 'text-status-success-text'}`}
                              >
                                {bal.remaining}
                              </span>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Leave Type Drawer */}
      <Drawer
        open={Boolean(ltDialog)}
        onOpenChange={(open) => !open && setLtDialog(null)}
        title={ltDialog?.id ? 'Edit Leave Type' : 'Create Leave Type'}
        description="Define quota defaults and payroll pay behavior."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setLtDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" form="leave-type-form" loading={savingLt}>
              Save Leave Type
            </Button>
          </div>
        }
      >
        {ltDialog ? (
          <form id="leave-type-form" onSubmit={handleSaveLeaveType} className="space-y-4">
            <FormField label="Name" htmlFor="lt_name" required>
              <Input
                id="lt_name"
                value={ltDialog.name}
                onChange={(e) => setLtDialog((p) => (p ? { ...p, name: e.target.value } : p))}
                required
              />
            </FormField>

            <FormField label="Default Annual Quota (Days)" htmlFor="lt_quota" required>
              <Input
                id="lt_quota"
                type="number"
                min={0}
                step="0.5"
                className="tabular-nums"
                value={ltDialog.annual_quota}
                onChange={(e) =>
                  setLtDialog((p) => (p ? { ...p, annual_quota: e.target.value } : p))
                }
                required
              />
            </FormField>

            <div className="flex items-center justify-between rounded-ds-md border border-hairline px-3 py-2.5">
              <span className="text-body font-medium text-ink-primary">
                Paid Leave (counts in payable days)
              </span>
              <Switch
                checked={ltDialog.is_paid}
                onCheckedChange={(checked) =>
                  setLtDialog((p) => (p ? { ...p, is_paid: checked } : p))
                }
              />
            </div>

            <div className="flex items-center justify-between rounded-ds-md border border-hairline px-3 py-2.5">
              <span className="text-body font-medium text-ink-primary">Active</span>
              <Switch
                checked={ltDialog.is_active}
                onCheckedChange={(checked) =>
                  setLtDialog((p) => (p ? { ...p, is_active: checked } : p))
                }
              />
            </div>
          </form>
        ) : null}
      </Drawer>

      {/* Bulk Allocate Drawer */}
      <Drawer
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        title="Bulk Allocate Yearly Leave Quotas"
        description="Assign each active leave type’s annual quota to active staff for the selected year."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setBulkOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="bulk-alloc-form" loading={bulking}>
              Run Bulk Allocation
            </Button>
          </div>
        }
      >
        <form id="bulk-alloc-form" onSubmit={handleBulkAllocate} className="space-y-4">
          <FormField label="Allocation Year" htmlFor="bulk_alloc_year" required>
            <Input
              id="bulk_alloc_year"
              type="number"
              min={2000}
              max={2100}
              className="tabular-nums"
              value={bulkYear}
              onChange={(e) => setBulkYear(e.target.value)}
              required
            />
          </FormField>

          <FormField label="Canteen Scope" htmlFor="bulk_alloc_canteen">
            <Select
              id="bulk_alloc_canteen"
              value={bulkCanteenId}
              onChange={(e) => setBulkCanteenId(e.target.value)}
            >
              <option value="all">All Canteens</option>
              {data.canteens.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </FormField>

          <div className="flex items-center justify-between gap-3 rounded-ds-md border border-hairline px-3 py-2.5">
            <div>
              <p className="text-body font-medium text-ink-primary">
                Overwrite Existing Allocations
              </p>
              <p className="text-caption text-ink-muted">
                Leave off to only fill missing allocations without resetting customized quotas.
              </p>
            </div>
            <Switch checked={bulkOverwrite} onCheckedChange={setBulkOverwrite} />
          </div>
        </form>
      </Drawer>

      {/* Single Staff Allocation Drawer */}
      <Drawer
        open={Boolean(editAlloc)}
        onOpenChange={(open) => !open && setEditAlloc(null)}
        title={editAlloc ? `Allocation · ${editAlloc.staff.name}` : 'Edit Allocation'}
        description={
          editAlloc ? `${editAlloc.leaveTypeName} for year ${filters.leaveYear}` : undefined
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditAlloc(null)}>
              Cancel
            </Button>
            <Button type="submit" form="single-alloc-form" loading={savingAlloc}>
              Save Quota
            </Button>
          </div>
        }
      >
        {editAlloc ? (
          <form id="single-alloc-form" onSubmit={handleSaveSingleAlloc} className="space-y-4">
            <FormField label="Allocated Days" htmlFor="single_alloc_days" required>
              <Input
                id="single_alloc_days"
                type="number"
                min={0}
                step="0.5"
                className="tabular-nums"
                value={editAlloc.days}
                onChange={(e) => setEditAlloc((p) => (p ? { ...p, days: e.target.value } : p))}
                required
              />
            </FormField>
          </form>
        ) : null}
      </Drawer>
    </div>
  );
}
