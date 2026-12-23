'use client';

import { useState, type FormEvent } from 'react';
import { History, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import {
  UpsertSalaryStructureSchema,
  type DayBasis,
  type SalaryStructure,
} from '@gla-canteen/shared';
import { formatDisplayDate } from '@gla-canteen/shared/design/tokens';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { DatePicker } from '@/components/ui/date-picker';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { EmptyState, FormField } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import { formatInr } from '@/lib/payroll/helpers';
import type {
  PayrollFiltersState,
  PayrollModulePayload,
  StaffSalaryHistoryGroup,
} from '@/lib/payroll/server';

interface StructureFormState {
  id?: string;
  staff_id: string;
  effective_from: string;
  base_salary: string;
  overtime_rate_hour: string;
  pf_applicable: boolean;
  esi_applicable: boolean;
  day_basis: DayBasis;
  fixed_days: string;
}

export function SalaryStructuresSection({
  data,
  filters,
  loading,
  onApplyFilters,
  onRefresh,
}: {
  data: PayrollModulePayload;
  filters: PayrollFiltersState;
  loading: boolean;
  onApplyFilters: (next: PayrollFiltersState) => void;
  onRefresh: () => Promise<void>;
}) {
  const toast = useToast();
  const [searchInput, setSearchInput] = useState(filters.q);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<StructureFormState>(() => ({
    staff_id: data.staffOptions[0]?.id ?? '',
    effective_from: data.serverBusinessDate,
    base_salary: '',
    overtime_rate_hour: '0',
    pf_applicable: true,
    esi_applicable: true,
    day_basis: 'calendar',
    fixed_days: '26',
  }));

  const [deleteTarget, setDeleteTarget] = useState<{
    group: StaffSalaryHistoryGroup;
    structure: SalaryStructure;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  function openCreateDialog(staffId?: string) {
    setForm({
      staff_id: staffId ?? data.staffOptions[0]?.id ?? '',
      effective_from: data.serverBusinessDate,
      base_salary: '',
      overtime_rate_hour: '0',
      pf_applicable: true,
      esi_applicable: true,
      day_basis: 'calendar',
      fixed_days: '26',
    });
    setDialogOpen(true);
  }

  function openEditDialog(group: StaffSalaryHistoryGroup, structure: SalaryStructure) {
    setForm({
      id: structure.id,
      staff_id: group.staff_id,
      effective_from: structure.effective_from,
      base_salary: String(structure.base_salary),
      overtime_rate_hour: String(structure.overtime_rate_hour),
      pf_applicable: structure.pf_applicable,
      esi_applicable: structure.esi_applicable,
      day_basis: structure.day_basis === 'fixed' ? 'fixed' : 'calendar',
      fixed_days: structure.fixed_days ? String(structure.fixed_days) : '26',
    });
    setDialogOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const payload = {
      id: form.id,
      staff_id: form.staff_id,
      effective_from: form.effective_from,
      base_salary: Number(form.base_salary),
      overtime_rate_hour: Number(form.overtime_rate_hour || '0'),
      pf_applicable: form.pf_applicable,
      esi_applicable: form.esi_applicable,
      day_basis: form.day_basis,
      fixed_days: form.day_basis === 'fixed' ? Number.parseInt(form.fixed_days || '26', 10) : null,
    };

    const parsed = UpsertSalaryStructureSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error('Validation error', parsed.error.issues[0]?.message);
      return;
    }

    setSaving(true);
    try {
      const endpoint = form.id ? `/api/payroll/structures/${form.id}` : '/api/payroll/structures';
      const method = form.id ? 'PATCH' : 'POST';
      const response = await apiFetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const resBody = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Could not save salary structure', resBody.error);
        return;
      }
      toast.success(
        form.id ? 'Salary structure updated' : 'Salary structure saved',
        `Effective from ${parsed.data.effective_from}.`,
      );
      setDialogOpen(false);
      await onRefresh();
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to save salary structure.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirmed() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await apiFetch(`/api/payroll/structures/${deleteTarget.structure.id}`, {
        method: 'DELETE',
      });
      const resBody = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Could not delete structure', resBody.error);
        return;
      }
      toast.success('Salary structure deleted');
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to delete salary structure.');
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Effective-Dated Salary Structures</CardTitle>
            <CardDescription>
              Each revision preserves history by effective date. Payroll runs use the latest
              structure effective on or before the end of the run month.
            </CardDescription>
          </div>
          <Button onClick={() => openCreateDialog()}>
            <Plus className="size-4" aria-hidden="true" />
            <span>Add Structure Revision</span>
          </Button>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
            onSubmit={(e) => {
              e.preventDefault();
              onApplyFilters({ ...filters, q: searchInput.trim() });
            }}
          >
            <div className="flex-1">
              <Input
                leadingIcon={<Search className="size-4" />}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search staff by name, employee code, or designation..."
              />
            </div>
            <div className="w-full sm:w-52">
              <Select
                value={filters.canteenId}
                onChange={(e) => onApplyFilters({ ...filters, canteenId: e.target.value })}
              >
                <option value="all">All Canteens</option>
                {data.canteens.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="secondary" loading={loading}>
              Filter
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {data.salaryGroups.length === 0 ? (
          <Card>
            <CardContent className="pt-6">
              <EmptyState
                title="No matching staff"
                description="No staff records match your search or canteen filter."
              />
            </CardContent>
          </Card>
        ) : (
          data.salaryGroups.map((group) => {
            const current = group.structures[0] ?? null;
            return (
              <Card key={group.staff_id}>
                <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-caption text-ink-muted">
                        {group.employee_code}
                      </span>
                      <CardTitle className="text-title">{group.staff_name}</CardTitle>
                      <StatusBadge status={group.is_active ? 'active' : 'inactive'} />
                      {!current ? <Badge variant="danger">No Structure Configured</Badge> : null}
                    </div>
                    <CardDescription>
                      {group.designation ?? 'Staff'} · {group.canteen_name} · Joined{' '}
                      {formatDisplayDate(group.joined_on) || group.joined_on}
                      {group.left_on
                        ? ` · Left ${formatDisplayDate(group.left_on) || group.left_on}`
                        : ''}
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => openCreateDialog(group.staff_id)}
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>New Revision</span>
                  </Button>
                </CardHeader>

                <CardContent>
                  {group.structures.length === 0 ? (
                    <p className="text-small text-status-locked-text">
                      This staff member will be excluded from generated payroll runs until an
                      effective salary structure is added.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-ds-md border border-hairline">
                      <table className="w-full text-left text-small">
                        <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                          <tr>
                            <th className="px-3 py-2 font-medium">Effective From</th>
                            <th className="px-3 py-2 text-right font-medium">Base Salary</th>
                            <th className="px-3 py-2 text-right font-medium">OT Rate / Hr</th>
                            <th className="px-3 py-2 font-medium">Day Basis</th>
                            <th className="px-3 py-2 font-medium">Statutory</th>
                            <th className="px-3 py-2 text-right font-medium">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline">
                          {group.structures.map((st, idx) => (
                            <tr key={st.id} className={idx === 0 ? 'bg-brand-soft/30' : undefined}>
                              <td className="px-3 py-2 font-medium tabular-nums">
                                <div className="flex items-center gap-2">
                                  <span>
                                    {formatDisplayDate(st.effective_from) || st.effective_from}
                                  </span>
                                  {idx === 0 ? (
                                    <Badge variant="accent" className="gap-1">
                                      <History className="size-3" aria-hidden="true" />
                                      Latest
                                    </Badge>
                                  ) : null}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-medium tabular-nums">
                                {formatInr(st.base_salary)}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums">
                                {formatInr(st.overtime_rate_hour)}
                              </td>
                              <td className="px-3 py-2 text-ink-secondary">
                                {st.day_basis === 'fixed'
                                  ? `Fixed (${st.fixed_days ?? 26} days)`
                                  : 'Calendar days'}
                              </td>
                              <td className="px-3 py-2">
                                <div className="flex gap-1.5">
                                  <Badge variant={st.pf_applicable ? 'success' : 'secondary'}>
                                    PF {st.pf_applicable ? 'ON' : 'OFF'}
                                  </Badge>
                                  <Badge variant={st.esi_applicable ? 'success' : 'secondary'}>
                                    ESI {st.esi_applicable ? 'ON' : 'OFF'}
                                  </Badge>
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right">
                                <div className="flex justify-end gap-1">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => openEditDialog(group, st)}
                                  >
                                    <Pencil className="size-3.5" aria-hidden="true" />
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setDeleteTarget({ group, structure: st })}
                                  >
                                    <Trash2
                                      className="size-3.5 text-status-danger-text"
                                      aria-hidden="true"
                                    />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Create / Edit Drawer */}
      <Drawer
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={form.id ? 'Edit Salary Structure' : 'Add Salary Structure Revision'}
        description="Changes take effect for payroll months ending on or after the effective date."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="salary-struct-form" loading={saving}>
              Save Structure
            </Button>
          </div>
        }
      >
        <form id="salary-struct-form" onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Staff Member" htmlFor="struct-staff" required>
            <Select
              id="struct-staff"
              value={form.staff_id}
              disabled={Boolean(form.id)}
              onChange={(e) => setForm({ ...form, staff_id: e.target.value })}
              required
            >
              {data.staffOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.employee_code} — {s.name}
                </option>
              ))}
            </Select>
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Effective From" htmlFor="struct-eff" required>
              <DatePicker
                id="struct-eff"
                value={form.effective_from}
                onChange={(val) => setForm({ ...form, effective_from: val })}
              />
            </FormField>
            <FormField label="Monthly Base Salary (INR)" htmlFor="struct-base" required>
              <Input
                id="struct-base"
                type="number"
                min="0"
                step="0.01"
                className="tabular-nums"
                value={form.base_salary}
                onChange={(e) => setForm({ ...form, base_salary: e.target.value })}
                required
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Overtime Rate / Hour (INR)" htmlFor="struct-ot" required>
              <Input
                id="struct-ot"
                type="number"
                min="0"
                step="0.01"
                className="tabular-nums"
                value={form.overtime_rate_hour}
                onChange={(e) => setForm({ ...form, overtime_rate_hour: e.target.value })}
                required
              />
            </FormField>
            <FormField label="Day Basis" htmlFor="struct-basis" required>
              <Select
                id="struct-basis"
                value={form.day_basis}
                onChange={(e) =>
                  setForm({
                    ...form,
                    day_basis: e.target.value === 'fixed' ? 'fixed' : 'calendar',
                  })
                }
              >
                <option value="calendar">Calendar days in month (28/29/30/31)</option>
                <option value="fixed">Fixed denominator (e.g. 26 days)</option>
              </Select>
            </FormField>
          </div>

          {form.day_basis === 'fixed' ? (
            <FormField label="Fixed Denominator Days (1–31)" htmlFor="struct-fixed-days" required>
              <Input
                id="struct-fixed-days"
                type="number"
                min="1"
                max="31"
                className="tabular-nums"
                value={form.fixed_days}
                onChange={(e) => setForm({ ...form, fixed_days: e.target.value })}
                required
              />
            </FormField>
          ) : null}

          <div className="space-y-2 rounded-ds-md border border-hairline p-3">
            <div className="flex items-center justify-between">
              <span className="text-body font-medium text-ink-primary">
                PF Applicable (on Base Pay)
              </span>
              <Switch
                checked={form.pf_applicable}
                onCheckedChange={(checked) => setForm({ ...form, pf_applicable: checked })}
              />
            </div>
            <div className="flex items-center justify-between border-t border-hairline pt-2">
              <span className="text-body font-medium text-ink-primary">
                ESI Applicable (on Gross Pay)
              </span>
              <Switch
                checked={form.esi_applicable}
                onCheckedChange={(checked) => setForm({ ...form, esi_applicable: checked })}
              />
            </div>
          </div>
        </form>
      </Drawer>

      {/* Delete ConfirmDialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Salary Structure Revision"
        description={
          deleteTarget
            ? `Remove the ${deleteTarget.structure.effective_from} structure (${formatInr(deleteTarget.structure.base_salary)}) for ${deleteTarget.group.staff_name}? Frozen structures in finalized payslips cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Revision"
        variant="danger"
        loading={deleting}
        onConfirm={() => void handleDeleteConfirmed()}
      />
    </div>
  );
}
