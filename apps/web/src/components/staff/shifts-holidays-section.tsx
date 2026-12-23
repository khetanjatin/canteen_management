'use client';

import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { UpsertHolidaySchema, UpsertShiftSchema } from '@gla-canteen/shared';
import { formatDisplayDate } from '@gla-canteen/shared/design/tokens';
import { useAuth } from '@/components/auth/auth-provider';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { DatePicker } from '@/components/ui/date-picker';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Drawer } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { FormField } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type {
  HolidayView,
  ShiftView,
  StaffFiltersState,
  StaffModulePayload,
} from '@/lib/staff/server';

interface ShiftForm {
  id?: string;
  name: string;
  start_time: string;
  end_time: string;
  grace_minutes: string;
  canteen_id: string;
  is_active: boolean;
}

interface HolidayForm {
  id?: string;
  holiday_date: string;
  name: string;
  canteen_id: string;
}

export function ShiftsSection({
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

  const [shiftDialog, setShiftDialog] = useState<ShiftForm | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSaveShift(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!shiftDialog) return;

    const graceTrimmed = shiftDialog.grace_minutes.trim();
    const parsed = UpsertShiftSchema.safeParse({
      id: shiftDialog.id,
      name: shiftDialog.name,
      start_time: shiftDialog.start_time,
      end_time: shiftDialog.end_time,
      grace_minutes: graceTrimmed ? Number(graceTrimmed) : null,
      canteen_id: shiftDialog.canteen_id || null,
      is_active: shiftDialog.is_active,
    });

    if (!parsed.success) {
      toast.error('Invalid shift input', parsed.error.issues[0]?.message);
      return;
    }

    setSaving(true);
    try {
      const isEdit = Boolean(parsed.data.id);
      const res = await apiFetch(
        isEdit ? `/api/staff/shifts/${parsed.data.id}` : '/api/staff/shifts',
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed.data),
        },
      );
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error('Failed saving shift', payload.error);
        return;
      }
      toast.success(isEdit ? 'Shift updated' : 'Shift created', parsed.data.name);
      setShiftDialog(null);
      await onApplyFilters(filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Failed saving shift', 'Network error.');
      }
    } finally {
      setSaving(false);
    }
  }

  function openEdit(sh: ShiftView) {
    setShiftDialog({
      id: sh.id,
      name: sh.name,
      start_time: sh.start_time.slice(0, 5),
      end_time: sh.end_time.slice(0, 5),
      grace_minutes: sh.grace_minutes === null ? '' : String(sh.grace_minutes),
      canteen_id: sh.canteen_id ?? '',
      is_active: sh.is_active,
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Shifts</CardTitle>
            <CardDescription>
              Start/end windows and grace periods. Blank grace inherits setting (
              {data.defaultGraceMinutes} min).
            </CardDescription>
          </div>
          {isSuperAdmin ? (
            <Button
              type="button"
              onClick={() =>
                setShiftDialog({
                  name: '',
                  start_time: '08:00',
                  end_time: '16:00',
                  grace_minutes: '',
                  canteen_id: '',
                  is_active: true,
                })
              }
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add Shift</span>
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto rounded-ds-md border border-hairline">
          <table className="w-full text-left text-small">
            <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
              <tr>
                <th className="px-3 py-2.5 font-medium">Shift Name</th>
                <th className="px-3 py-2.5 font-medium">Scope</th>
                <th className="px-3 py-2.5 font-medium">Hours</th>
                <th className="px-3 py-2.5 text-right font-medium">Grace</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                {isSuperAdmin ? (
                  <th className="px-3 py-2.5 text-right font-medium">Actions</th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {data.shifts.length === 0 ? (
                <tr>
                  <td
                    colSpan={isSuperAdmin ? 6 : 5}
                    className="px-3 py-8 text-center text-ink-muted"
                  >
                    No shifts configured yet.
                  </td>
                </tr>
              ) : (
                data.shifts.map((sh) => (
                  <tr key={sh.id}>
                    <td className="px-3 py-2.5 font-medium text-ink-primary">{sh.name}</td>
                    <td className="px-3 py-2.5 text-ink-secondary">
                      {sh.canteen_name ?? 'All Canteens'}
                    </td>
                    <td className="px-3 py-2.5 font-mono tabular-nums text-ink-primary">
                      {sh.start_time.slice(0, 5)} &ndash; {sh.end_time.slice(0, 5)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-ink-secondary">
                      {sh.grace_minutes !== null
                        ? `${sh.grace_minutes} min`
                        : `${data.defaultGraceMinutes} min (default)`}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={sh.is_active ? 'active' : 'inactive'} />
                    </td>
                    {isSuperAdmin ? (
                      <td className="px-3 py-2.5 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(sh)}
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>

      <Drawer
        open={Boolean(shiftDialog)}
        onOpenChange={(open) => !open && setShiftDialog(null)}
        title={shiftDialog?.id ? 'Edit Shift' : 'Create Shift'}
        description="Configure working hours, grace tolerance, and optional canteen scope."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShiftDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" form="shift-form" loading={saving}>
              Save Shift
            </Button>
          </div>
        }
      >
        {shiftDialog ? (
          <form id="shift-form" onSubmit={handleSaveShift} className="space-y-4">
            <FormField label="Shift Name" htmlFor="shift_name" required>
              <Input
                id="shift_name"
                placeholder="Morning Shift"
                value={shiftDialog.name}
                onChange={(e) => setShiftDialog((p) => (p ? { ...p, name: e.target.value } : p))}
                required
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Start Time" htmlFor="shift_start" required>
                <Input
                  id="shift_start"
                  type="time"
                  value={shiftDialog.start_time}
                  onChange={(e) =>
                    setShiftDialog((p) => (p ? { ...p, start_time: e.target.value } : p))
                  }
                  required
                />
              </FormField>
              <FormField label="End Time" htmlFor="shift_end" required>
                <Input
                  id="shift_end"
                  type="time"
                  value={shiftDialog.end_time}
                  onChange={(e) =>
                    setShiftDialog((p) => (p ? { ...p, end_time: e.target.value } : p))
                  }
                  required
                />
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label="Grace Minutes"
                htmlFor="shift_grace"
                hint={`Leave blank for default (${data.defaultGraceMinutes}m).`}
              >
                <Input
                  id="shift_grace"
                  type="number"
                  min={0}
                  max={180}
                  className="tabular-nums"
                  placeholder={String(data.defaultGraceMinutes)}
                  value={shiftDialog.grace_minutes}
                  onChange={(e) =>
                    setShiftDialog((p) => (p ? { ...p, grace_minutes: e.target.value } : p))
                  }
                />
              </FormField>
              <FormField label="Canteen Scope" htmlFor="shift_canteen">
                <Select
                  id="shift_canteen"
                  value={shiftDialog.canteen_id}
                  onChange={(e) =>
                    setShiftDialog((p) => (p ? { ...p, canteen_id: e.target.value } : p))
                  }
                >
                  <option value="">All Canteens (Global)</option>
                  {data.canteens.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>

            <div className="flex items-center justify-between rounded-ds-md border border-hairline px-3 py-2.5">
              <span className="text-body font-medium text-ink-primary">Shift Active</span>
              <Switch
                checked={shiftDialog.is_active}
                onCheckedChange={(checked) =>
                  setShiftDialog((p) => (p ? { ...p, is_active: checked } : p))
                }
              />
            </div>
          </form>
        ) : null}
      </Drawer>
    </Card>
  );
}

export function HolidaysSection({
  data,
  filters,
  onApplyFilters,
}: {
  data: StaffModulePayload;
  filters: StaffFiltersState;
  onApplyFilters: (next: StaffFiltersState) => Promise<void>;
}) {
  const toast = useToast();
  const [holDialog, setHolDialog] = useState<HolidayForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<HolidayView | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleSaveHoliday(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!holDialog) return;

    const parsed = UpsertHolidaySchema.safeParse({
      id: holDialog.id,
      holiday_date: holDialog.holiday_date,
      name: holDialog.name,
      canteen_id: holDialog.canteen_id || null,
    });
    if (!parsed.success) {
      toast.error('Invalid holiday input', parsed.error.issues[0]?.message);
      return;
    }

    setSaving(true);
    try {
      const isEdit = Boolean(parsed.data.id);
      const res = await apiFetch(
        isEdit ? `/api/staff/holidays/${parsed.data.id}` : '/api/staff/holidays',
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed.data),
        },
      );
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error('Failed saving holiday', payload.error);
        return;
      }
      toast.success(isEdit ? 'Holiday updated' : 'Holiday added', parsed.data.name);
      setHolDialog(null);
      await onApplyFilters(filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Failed saving holiday', 'Network error.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteHoliday() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiFetch(`/api/staff/holidays/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error('Could not delete holiday', payload.error);
        return;
      }
      toast.success('Holiday removed', deleteTarget.name);
      setDeleteTarget(null);
      await onApplyFilters(filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Delete failed', 'Network error.');
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Holiday Calendar ({filters.holidayYear})</CardTitle>
            <CardDescription>
              Holidays listed here are marked automatically when generating monthly attendance.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Input
              type="number"
              aria-label="Holiday year"
              className="w-28 tabular-nums"
              min={2000}
              max={2100}
              value={filters.holidayYear}
              onChange={(e) => {
                const yr = Number.parseInt(e.target.value, 10);
                if (Number.isFinite(yr) && yr >= 2000 && yr <= 2100) {
                  void onApplyFilters({ ...filters, holidayYear: yr });
                }
              }}
            />
            <Button
              type="button"
              onClick={() =>
                setHolDialog({
                  holiday_date: `${filters.holidayYear}-01-26`,
                  name: '',
                  canteen_id: '',
                })
              }
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add Holiday</span>
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto rounded-ds-md border border-hairline">
          <table className="w-full text-left text-small">
            <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
              <tr>
                <th className="px-3 py-2.5 font-medium">Date</th>
                <th className="px-3 py-2.5 font-medium">Holiday Name</th>
                <th className="px-3 py-2.5 font-medium">Scope</th>
                <th className="px-3 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {data.holidays.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-8 text-center text-ink-muted">
                    No holidays defined for {filters.holidayYear}.
                  </td>
                </tr>
              ) : (
                data.holidays.map((hol) => (
                  <tr key={hol.id}>
                    <td className="px-3 py-2.5 tabular-nums whitespace-nowrap text-ink-primary">
                      {formatDisplayDate(hol.holiday_date) || hol.holiday_date}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-ink-primary">{hol.name}</td>
                    <td className="px-3 py-2.5">
                      <Badge variant="outline">{hol.canteen_name ?? 'All Canteens'}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setHolDialog({
                              id: hol.id,
                              holiday_date: hol.holiday_date,
                              name: hol.name,
                              canteen_id: hol.canteen_id ?? '',
                            })
                          }
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setDeleteTarget(hol)}
                        >
                          <Trash2 className="size-3.5 text-status-danger-text" aria-hidden="true" />
                          <span>Delete</span>
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>

      {/* Holiday Drawer */}
      <Drawer
        open={Boolean(holDialog)}
        onOpenChange={(open) => !open && setHolDialog(null)}
        title={holDialog?.id ? 'Edit Holiday' : 'Add Holiday'}
        description="Define a campus-wide or canteen-specific paid holiday."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setHolDialog(null)}>
              Cancel
            </Button>
            <Button type="submit" form="holiday-form" loading={saving}>
              Save Holiday
            </Button>
          </div>
        }
      >
        {holDialog ? (
          <form id="holiday-form" onSubmit={handleSaveHoliday} className="space-y-4">
            <FormField label="Holiday Date" htmlFor="hol_date" required>
              <DatePicker
                id="hol_date"
                value={holDialog.holiday_date}
                onChange={(val) => setHolDialog((p) => (p ? { ...p, holiday_date: val } : p))}
              />
            </FormField>
            <FormField label="Holiday Name" htmlFor="hol_name" required>
              <Input
                id="hol_name"
                placeholder="e.g. Republic Day"
                value={holDialog.name}
                onChange={(e) => setHolDialog((p) => (p ? { ...p, name: e.target.value } : p))}
                required
              />
            </FormField>
            <FormField label="Canteen Scope" htmlFor="hol_canteen">
              <Select
                id="hol_canteen"
                value={holDialog.canteen_id}
                onChange={(e) =>
                  setHolDialog((p) => (p ? { ...p, canteen_id: e.target.value } : p))
                }
              >
                <option value="">All Canteens (University-wide)</option>
                {data.canteens.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </form>
        ) : null}
      </Drawer>

      {/* Delete ConfirmDialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Holiday"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.name}" (${deleteTarget.holiday_date}) from the holiday calendar?`
            : ''
        }
        confirmLabel="Remove Holiday"
        variant="danger"
        loading={deleting}
        onConfirm={() => void handleDeleteHoliday()}
      />
    </Card>
  );
}
