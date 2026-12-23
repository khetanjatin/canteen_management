'use client';

import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  History,
  Lock,
} from 'lucide-react';
import {
  AdminUpsertAttendanceSchema,
  BulkMarkAttendanceSchema,
  GenerateMonthAttendanceSchema,
  type AttendanceStatus,
} from '@gla-canteen/shared';
import { useAuth } from '@/components/auth/auth-provider';
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { RelativeTimestamp, Switch } from '@/components/ui/controls';
import { DatePicker } from '@/components/ui/date-picker';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Drawer, Tooltip } from '@/components/ui/overlay';
import { Select } from '@/components/ui/select';
import { FormField } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import { ATTENDANCE_STATUS_SHORT, filterDatesByWeekdays } from '@/lib/staff/helpers';
import type {
  AttendanceAuditEntry,
  AttendanceCellView,
  StaffFiltersState,
  StaffModulePayload,
  StaffProfileRow,
} from '@/lib/staff/server';

const CELL_STYLES: Record<AttendanceStatus, string> = {
  present: 'bg-status-success-soft text-status-success-text border-[#BBF7D0]',
  half_day: 'bg-brand-soft text-brand-text border-[#99F6E4]',
  absent: 'bg-status-danger-soft text-status-danger-text border-[#FECACA]',
  leave: 'bg-status-indigo-soft text-status-indigo-text border-[#C7D2FE]',
  week_off: 'bg-subtle text-ink-secondary border-web-border',
  holiday: 'bg-status-locked-soft text-status-locked-text border-[#FDE68A]',
};

const WEEKDAYS = [
  { dow: 0, label: 'Sun' },
  { dow: 1, label: 'Mon' },
  { dow: 2, label: 'Tue' },
  { dow: 3, label: 'Wed' },
  { dow: 4, label: 'Thu' },
  { dow: 5, label: 'Fri' },
  { dow: 6, label: 'Sat' },
] as const;

function shiftYearMonth(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return ym;
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function AttendanceGridSection({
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
  const { profile } = useAuth();
  const toast = useToast();
  const grid = data.attendanceGrid;

  const isPayrollLocked = grid.payrollStatus === 'finalized' || grid.payrollStatus === 'paid';
  const isCanteenLocked = Boolean(grid.canteen?.is_locked) && profile.role !== 'super_admin';
  const editsBlocked = isPayrollLocked || isCanteenLocked;

  const [editCell, setEditCell] = useState<{
    staff: StaffProfileRow;
    date: string;
    existing: AttendanceCellView | null;
  } | null>(null);
  const [cellStatus, setCellStatus] = useState<AttendanceStatus>('present');
  const [cellLeaveTypeId, setCellLeaveTypeId] = useState('');
  const [cellCheckIn, setCellCheckIn] = useState('');
  const [cellCheckOut, setCellCheckOut] = useState('');
  const [cellOtMins, setCellOtMins] = useState('0');
  const [cellNote, setCellNote] = useState('');
  const [savingCell, setSavingCell] = useState(false);

  const [genOpen, setGenOpen] = useState(false);
  const [genMode, setGenMode] = useState<'holidays_and_weekoffs' | 'full_month_default'>(
    'holidays_and_weekoffs',
  );
  const [genWeekOffs, setGenWeekOffs] = useState<number[]>([0]);
  const [genOverwrite, setGenOverwrite] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<AttendanceStatus>('week_off');
  const [bulkLeaveTypeId, setBulkLeaveTypeId] = useState('');
  const [bulkMode, setBulkMode] = useState<'single_date' | 'weekdays' | 'calendar_holidays'>(
    'single_date',
  );
  const [bulkDate, setBulkDate] = useState(grid.days[0]?.date ?? data.serverBusinessDate);
  const [bulkWeekdays, setBulkWeekdays] = useState<number[]>([0]);
  const [bulkNote, setBulkNote] = useState('');
  const [bulkOverwrite, setBulkOverwrite] = useState(true);
  const [bulking, setBulking] = useState(false);

  const [auditOpen, setAuditOpen] = useState(false);

  const monthHolidays = grid.days.filter((d) => d.holidayName !== null);

  function openEditCellDrawer(staff: StaffProfileRow, date: string) {
    const existing = grid.cells[`${staff.id}:${date}`] ?? null;
    setEditCell({ staff, date, existing });
    setCellStatus(existing?.status ?? 'present');
    setCellLeaveTypeId(existing?.leave_type_id ?? data.leaveTypes[0]?.id ?? '');
    setCellCheckIn(existing?.check_in ? existing.check_in.slice(0, 5) : '');
    setCellCheckOut(existing?.check_out ? existing.check_out.slice(0, 5) : '');
    setCellOtMins(String(existing?.overtime_minutes ?? 0));
    setCellNote(existing?.note ?? '');
  }

  async function handleSaveCell(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editCell || !grid.canteen) return;

    const parsed = AdminUpsertAttendanceSchema.safeParse({
      staff_id: editCell.staff.id,
      canteen_id: grid.canteen.id,
      business_date: editCell.date,
      status: cellStatus,
      leave_type_id: cellStatus === 'leave' ? cellLeaveTypeId || null : null,
      check_in:
        (cellStatus === 'present' || cellStatus === 'half_day') && cellCheckIn ? cellCheckIn : null,
      check_out:
        (cellStatus === 'present' || cellStatus === 'half_day') && cellCheckOut
          ? cellCheckOut
          : null,
      overtime_minutes: Number(cellOtMins) || 0,
      note: cellNote.trim() || null,
    });

    if (!parsed.success) {
      toast.error('Invalid attendance entry', parsed.error.issues[0]?.message);
      return;
    }

    setSavingCell(true);
    try {
      const res = await apiFetch('/api/staff/attendance', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error('Failed saving attendance', payload.error);
        return;
      }
      toast.success('Attendance updated', `${editCell.staff.name} · ${editCell.date}`);
      setEditCell(null);
      await onApplyFilters(filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Failed saving attendance', 'Network error.');
      }
    } finally {
      setSavingCell(false);
    }
  }

  async function handleGenerateMonth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!grid.canteen) return;

    const parsed = GenerateMonthAttendanceSchema.safeParse({
      canteen_id: grid.canteen.id,
      month: `${grid.month}-01`,
      week_off_days: genWeekOffs,
      mode: genMode,
      overwrite: genOverwrite,
    });
    if (!parsed.success) {
      toast.error('Invalid generation parameters', parsed.error.issues[0]?.message);
      return;
    }

    setGenerating(true);
    try {
      const res = await apiFetch('/api/staff/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate_month', ...parsed.data }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        holiday_rows?: number;
        week_off_rows?: number;
        present_rows?: number;
        error?: string;
      };
      if (!res.ok) {
        toast.error('Generation failed', payload.error);
        return;
      }
      toast.success(
        'Monthly attendance generated',
        `Holidays: ${payload.holiday_rows ?? 0}, Week-offs: ${payload.week_off_rows ?? 0}, Present: ${payload.present_rows ?? 0}`,
      );
      setGenOpen(false);
      await onApplyFilters(filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Generation failed', 'Network error.');
      }
    } finally {
      setGenerating(false);
    }
  }

  async function handleBulkMark(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!grid.canteen) return;

    let targetDates: string[] = [];
    if (bulkMode === 'single_date') {
      targetDates = bulkDate ? [bulkDate] : [];
    } else if (bulkMode === 'weekdays') {
      targetDates = filterDatesByWeekdays(grid.month, bulkWeekdays);
    } else {
      targetDates = monthHolidays.map((d) => d.date);
    }

    const parsed = BulkMarkAttendanceSchema.safeParse({
      canteen_id: grid.canteen.id,
      dates: targetDates,
      status: bulkStatus,
      leave_type_id: bulkStatus === 'leave' ? bulkLeaveTypeId || null : null,
      note: bulkNote.trim() || null,
      overwrite: bulkOverwrite,
    });
    if (!parsed.success) {
      toast.error('Invalid bulk mark input', parsed.error.issues[0]?.message);
      return;
    }

    setBulking(true);
    try {
      const res = await apiFetch('/api/staff/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_mark', ...parsed.data }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        affected_rows?: number;
        error?: string;
      };
      if (!res.ok) {
        toast.error('Bulk mark failed', payload.error);
        return;
      }
      toast.success(
        'Bulk attendance updated',
        `Updated ${payload.affected_rows ?? 0} attendance cells.`,
      );
      setBulkOpen(false);
      await onApplyFilters(filters);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Bulk mark failed', 'Network error.');
      }
    } finally {
      setBulking(false);
    }
  }

  const cellAuditRows: AttendanceAuditEntry[] = editCell
    ? grid.audit.filter(
        (a) => a.staff_id === editCell.staff.id && a.business_date === editCell.date,
      )
    : [];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle>Attendance Calendar Grid</CardTitle>
            <CardDescription>
              Admin edits bypass manager edit windows and log every change to <code>audit_log</code>
              . Shift grace and overtime calculate automatically.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setAuditOpen(true)}>
              <History className="size-4" aria-hidden="true" />
              <span>Audit Log ({grid.audit.length})</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={editsBlocked || !grid.canteen}
              onClick={() => {
                setBulkMode('single_date');
                setBulkDate(grid.days[0]?.date ?? data.serverBusinessDate);
                setBulkStatus('week_off');
                setBulkNote('');
                setBulkOpen(true);
              }}
            >
              <CheckSquare className="size-4" aria-hidden="true" />
              <span>Bulk Mark</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={editsBlocked || !grid.canteen}
              onClick={() => setGenOpen(true)}
            >
              <CalendarPlus className="size-4" aria-hidden="true" />
              <span>Generate Month</span>
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <FormField label="Canteen" htmlFor="att_canteen_select">
            <Select
              id="att_canteen_select"
              value={filters.attCanteenId}
              onChange={(e) => void onApplyFilters({ ...filters, attCanteenId: e.target.value })}
            >
              {data.canteens.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </FormField>

          <FormField label="Month" htmlFor="att_month_input">
            <div className="flex items-center gap-1.5">
              <IconButton
                aria-label="Previous month"
                variant="secondary"
                disabled={loading}
                onClick={() =>
                  void onApplyFilters({
                    ...filters,
                    attMonth: shiftYearMonth(filters.attMonth, -1),
                  })
                }
              >
                <ChevronLeft className="size-4" />
              </IconButton>
              <Input
                id="att_month_input"
                type="month"
                className="tabular-nums"
                value={filters.attMonth}
                disabled={loading}
                onChange={(e) => void onApplyFilters({ ...filters, attMonth: e.target.value })}
              />
              <IconButton
                aria-label="Next month"
                variant="secondary"
                disabled={loading}
                onClick={() =>
                  void onApplyFilters({
                    ...filters,
                    attMonth: shiftYearMonth(filters.attMonth, 1),
                  })
                }
              >
                <ChevronRight className="size-4" />
              </IconButton>
            </div>
          </FormField>

          <div className="flex flex-wrap items-end gap-1.5 text-caption">
            {(Object.keys(ATTENDANCE_STATUS_SHORT) as AttendanceStatus[]).map((st) => (
              <span
                key={st}
                className={`rounded-ds border px-2 py-1 font-medium capitalize ${CELL_STYLES[st]}`}
              >
                {ATTENDANCE_STATUS_SHORT[st]} &middot; {st.replace('_', ' ')}
              </span>
            ))}
          </div>
        </div>

        {isPayrollLocked ? (
          <div className="bg-status-danger-soft text-status-danger-text flex items-center gap-2 rounded-ds-md border border-[#FECACA] px-4 py-2.5 text-small">
            <Lock className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Attendance is locked for {grid.month} because payroll run is{' '}
              <strong>{grid.payrollStatus}</strong>. Reopen the payroll run before editing.
            </span>
          </div>
        ) : null}

        {isCanteenLocked ? (
          <div className="bg-status-locked-soft text-status-locked-text flex items-center gap-2 rounded-ds-md border border-[#FDE68A] px-4 py-2.5 text-small">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Canteen is locked ({grid.canteen?.lock_reason ?? 'Locked'}). Only super admin can edit
              attendance while locked.
            </span>
          </div>
        ) : null}

        {monthHolidays.length > 0 ? (
          <div className="bg-surface flex flex-wrap items-center gap-2 rounded-ds-md border border-hairline px-3 py-2 text-caption">
            <span className="font-semibold text-ink-secondary">Month Holidays:</span>
            {monthHolidays.map((h) => (
              <Badge key={h.date} variant="locked">
                {h.date}: {h.holidayName}
              </Badge>
            ))}
          </div>
        ) : null}

        {grid.staffRows.length === 0 ? (
          <p className="rounded-ds-md border border-hairline py-8 text-center text-small text-ink-muted">
            No staff employed at {grid.canteen?.name ?? 'this canteen'} during {grid.month}.
          </p>
        ) : (
          <div className="max-h-[65vh] overflow-auto rounded-ds-md border border-web-border bg-canvas">
            <table className="w-full border-collapse text-caption">
              <thead className="bg-table-header sticky top-0 z-20">
                <tr className="border-b border-web-border">
                  <th className="bg-table-header sticky left-0 z-30 min-w-[190px] border-r border-web-border px-3 py-2.5 text-left text-caption font-semibold uppercase tracking-wide text-table-header-ink">
                    Staff Member
                  </th>
                  {grid.days.map((d) => (
                    <th
                      key={d.date}
                      title={d.holidayName ?? `${d.date} (${d.weekdayShort})`}
                      className={`min-w-[38px] border-r border-web-border px-1 py-1.5 text-center text-caption font-semibold uppercase tabular-nums ${
                        d.holidayName
                          ? 'bg-status-locked-soft text-status-locked-text'
                          : d.isSunday
                            ? 'bg-table-header text-ink-muted'
                            : 'text-table-header-ink'
                      }`}
                    >
                      <div>{d.day}</div>
                      <div className="text-[10px] font-medium">
                        {d.holidayName ? 'HOL' : d.weekdayShort[0]}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-web-border">
                {grid.staffRows.map((st) => (
                  <tr key={st.id} className="even:bg-table-zebra hover:bg-brand-soft/60">
                    <td className="bg-canvas sticky left-0 z-10 border-r border-web-border px-3 py-2">
                      <p className="truncate font-medium text-ink-primary">{st.name}</p>
                      <p className="truncate text-[11px] text-ink-muted">
                        {st.employee_code}
                        {st.shift_name ? ` · ${st.shift_name}` : ''}
                      </p>
                    </td>
                    {grid.days.map((d) => {
                      const beforeJoin = d.date < st.joined_on;
                      const afterLeave = Boolean(st.left_on && d.date > st.left_on);
                      if (beforeJoin || afterLeave) {
                        return (
                          <td
                            key={d.date}
                            className="bg-surface text-ink-muted border-r border-hairline text-center"
                            title="Not active on this date"
                          >
                            &middot;
                          </td>
                        );
                      }

                      const cell = grid.cells[`${st.id}:${d.date}`];
                      const shortLabel = cell ? ATTENDANCE_STATUS_SHORT[cell.status] : '—';
                      const cls = cell
                        ? CELL_STYLES[cell.status]
                        : 'border-transparent text-ink-muted hover:border-hairline';
                      const tip = cell
                        ? `${cell.status.replace('_', ' ')} (${cell.late_minutes}m late, ${cell.overtime_minutes}m OT)${cell.note ? ` — ${cell.note}` : ''}`
                        : `Mark ${st.name} on ${d.date}`;

                      return (
                        <td key={d.date} className="border-r border-hairline p-0.5 text-center">
                          <Tooltip content={tip}>
                            <button
                              type="button"
                              disabled={editsBlocked}
                              onClick={() => openEditCellDrawer(st, d.date)}
                              className={`inline-flex h-7 w-8 flex-col items-center justify-center rounded-ds border text-[11px] font-semibold transition-colors duration-fast disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 ${cls}`}
                            >
                              <span>{shortLabel}</span>
                              {cell && (cell.late_minutes > 0 || cell.overtime_minutes > 0) ? (
                                <span className="text-[8px] leading-none">
                                  {cell.late_minutes > 0 ? 'L' : ''}
                                  {cell.overtime_minutes > 0 ? '+' : ''}
                                </span>
                              ) : null}
                            </button>
                          </Tooltip>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>

      {/* Edit Single Day Drawer */}
      <Drawer
        open={Boolean(editCell)}
        onOpenChange={(open) => !open && setEditCell(null)}
        title={editCell ? `${editCell.staff.name} · ${editCell.date}` : 'Edit Attendance'}
        description="Updates status, leave type, check-in/out times, and overtime. Changes are logged."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditCell(null)}>
              Cancel
            </Button>
            <Button type="submit" form="att-cell-form" loading={savingCell} disabled={editsBlocked}>
              Save Attendance
            </Button>
          </div>
        }
      >
        {editCell ? (
          <form id="att-cell-form" onSubmit={handleSaveCell} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Status" htmlFor="cell_status" required>
                <Select
                  id="cell_status"
                  value={cellStatus}
                  onChange={(e) => setCellStatus(e.target.value as AttendanceStatus)}
                >
                  <option value="present">Present</option>
                  <option value="half_day">Half Day</option>
                  <option value="absent">Absent</option>
                  <option value="leave">Leave</option>
                  <option value="week_off">Week Off</option>
                  <option value="holiday">Holiday</option>
                </Select>
              </FormField>

              {cellStatus === 'leave' ? (
                <FormField label="Leave Type" htmlFor="cell_leave_type">
                  <Select
                    id="cell_leave_type"
                    value={cellLeaveTypeId}
                    onChange={(e) => setCellLeaveTypeId(e.target.value)}
                  >
                    {data.leaveTypes.map((lt) => (
                      <option key={lt.id} value={lt.id}>
                        {lt.name} ({lt.is_paid ? 'Paid' : 'Unpaid'})
                      </option>
                    ))}
                  </Select>
                </FormField>
              ) : (
                <FormField label="Manual Overtime (Minutes)" htmlFor="cell_ot">
                  <Input
                    id="cell_ot"
                    type="number"
                    min={0}
                    max={1440}
                    className="tabular-nums"
                    value={cellOtMins}
                    onChange={(e) => setCellOtMins(e.target.value)}
                  />
                </FormField>
              )}
            </div>

            {cellStatus === 'present' || cellStatus === 'half_day' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Check-In (HH:MM)" htmlFor="cell_in">
                  <Input
                    id="cell_in"
                    type="time"
                    value={cellCheckIn}
                    onChange={(e) => setCellCheckIn(e.target.value)}
                  />
                </FormField>
                <FormField label="Check-Out (HH:MM)" htmlFor="cell_out">
                  <Input
                    id="cell_out"
                    type="time"
                    value={cellCheckOut}
                    onChange={(e) => setCellCheckOut(e.target.value)}
                  />
                </FormField>
              </div>
            ) : null}

            {editCell.existing ? (
              <div className="bg-surface flex flex-wrap gap-4 rounded-ds-md border border-hairline px-3 py-2 text-caption tabular-nums">
                <span>
                  Late: <strong>{editCell.existing.late_minutes} min</strong>
                </span>
                <span>
                  Early Leave: <strong>{editCell.existing.early_leave_minutes} min</strong>
                </span>
                <span>
                  Overtime: <strong>{editCell.existing.overtime_minutes} min</strong>
                </span>
              </div>
            ) : null}

            <FormField label="Note" htmlFor="cell_note">
              <Input
                id="cell_note"
                placeholder="Reason for manual edit or remark..."
                value={cellNote}
                onChange={(e) => setCellNote(e.target.value)}
              />
            </FormField>

            {cellAuditRows.length > 0 ? (
              <div className="rounded-ds-md border border-hairline p-3">
                <p className="text-caption mb-2 font-semibold uppercase text-ink-secondary">
                  Cell Change History
                </p>
                <ul className="max-h-36 space-y-1.5 overflow-y-auto text-caption">
                  {cellAuditRows.map((entry) => (
                    <li key={entry.id} className="flex justify-between gap-2">
                      <span>
                        <strong>{entry.action}</strong>:{' '}
                        {entry.old_status ? `${entry.old_status} → ` : ''}
                        <strong>{entry.new_status ?? 'deleted'}</strong>
                      </span>
                      <span className="text-ink-muted whitespace-nowrap">
                        {entry.actor_username ? `@${entry.actor_username}` : 'System'} ·{' '}
                        {entry.at.slice(0, 16).replace('T', ' ')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </form>
        ) : null}
      </Drawer>

      {/* Generate Month Attendance Dialog */}
      <Dialog open={genOpen} onOpenChange={setGenOpen}>
        <DialogContent onClose={() => setGenOpen(false)}>
          <DialogHeader>
            <DialogTitle>Generate Attendance for {grid.month}</DialogTitle>
            <DialogDescription>
              Automatically respects calendar holidays ({monthHolidays.length} holiday
              {monthHolidays.length === 1 ? '' : 's'} this month) and marks weekly offs.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGenerateMonth}>
            <DialogBody>
              <FormField label="Generation Mode" htmlFor="gen_mode">
                <Select
                  id="gen_mode"
                  value={genMode}
                  onChange={(e) =>
                    setGenMode(e.target.value as 'holidays_and_weekoffs' | 'full_month_default')
                  }
                >
                  <option value="holidays_and_weekoffs">
                    Fill Holidays &amp; Week-Offs only (leave working days for managers)
                  </option>
                  <option value="full_month_default">
                    Fill Holidays, Week-Offs &amp; default Working Days as Present
                  </option>
                </Select>
              </FormField>

              <FormField label="Weekly Off Days">
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((w) => {
                    const active = genWeekOffs.includes(w.dow);
                    return (
                      <Button
                        key={w.dow}
                        type="button"
                        size="sm"
                        variant={active ? 'primary' : 'secondary'}
                        onClick={() =>
                          setGenWeekOffs((prev) =>
                            prev.includes(w.dow)
                              ? prev.filter((x) => x !== w.dow)
                              : [...prev, w.dow],
                          )
                        }
                      >
                        {w.label}
                      </Button>
                    );
                  })}
                </div>
              </FormField>

              <div className="flex items-center justify-between gap-3 rounded-ds-md border border-hairline px-3 py-2.5">
                <div>
                  <p className="text-body font-medium text-ink-primary">
                    Overwrite Existing Marked Days
                  </p>
                  <p className="text-caption text-ink-muted">
                    Leave off to preserve manually marked attendance and approved leaves.
                  </p>
                </div>
                <Switch
                  checked={genOverwrite}
                  onCheckedChange={setGenOverwrite}
                  aria-label="Overwrite existing marked days"
                />
              </div>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setGenOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={generating}>
                Generate Attendance
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk Mark Dialog */}
      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent onClose={() => setBulkOpen(false)}>
          <DialogHeader>
            <DialogTitle>Bulk-Mark Week-Offs / Holidays</DialogTitle>
            <DialogDescription>
              Apply an attendance status to all active staff in {grid.canteen?.name} for selected
              dates.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBulkMark}>
            <DialogBody>
              <FormField label="Target Dates" htmlFor="bulk_target_mode">
                <Select
                  id="bulk_target_mode"
                  value={bulkMode}
                  onChange={(e) =>
                    setBulkMode(e.target.value as 'single_date' | 'weekdays' | 'calendar_holidays')
                  }
                >
                  <option value="single_date">Specific Date</option>
                  <option value="weekdays">All Matching Weekdays in {grid.month}</option>
                  <option value="calendar_holidays">
                    All Calendar Holidays in {grid.month} ({monthHolidays.length})
                  </option>
                </Select>
              </FormField>

              {bulkMode === 'single_date' ? (
                <FormField label="Business Date" htmlFor="bulk_date_input" required>
                  <DatePicker id="bulk_date_input" value={bulkDate} onChange={setBulkDate} />
                </FormField>
              ) : null}

              {bulkMode === 'weekdays' ? (
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((w) => {
                    const active = bulkWeekdays.includes(w.dow);
                    return (
                      <Button
                        key={w.dow}
                        type="button"
                        size="sm"
                        variant={active ? 'primary' : 'secondary'}
                        onClick={() =>
                          setBulkWeekdays((prev) =>
                            prev.includes(w.dow)
                              ? prev.filter((x) => x !== w.dow)
                              : [...prev, w.dow],
                          )
                        }
                      >
                        {w.label}
                      </Button>
                    );
                  })}
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Status" htmlFor="bulk_status">
                  <Select
                    id="bulk_status"
                    value={bulkStatus}
                    onChange={(e) => setBulkStatus(e.target.value as AttendanceStatus)}
                  >
                    <option value="week_off">Week Off</option>
                    <option value="holiday">Holiday</option>
                    <option value="present">Present</option>
                    <option value="absent">Absent</option>
                    <option value="leave">Leave</option>
                  </Select>
                </FormField>

                {bulkStatus === 'leave' ? (
                  <FormField label="Leave Type" htmlFor="bulk_leave_type">
                    <Select
                      id="bulk_leave_type"
                      value={bulkLeaveTypeId}
                      onChange={(e) => setBulkLeaveTypeId(e.target.value)}
                    >
                      {data.leaveTypes.map((lt) => (
                        <option key={lt.id} value={lt.id}>
                          {lt.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                ) : (
                  <FormField label="Note (Optional)" htmlFor="bulk_note">
                    <Input
                      id="bulk_note"
                      placeholder="e.g. Republic Day / Sunday Off"
                      value={bulkNote}
                      onChange={(e) => setBulkNote(e.target.value)}
                    />
                  </FormField>
                )}
              </div>

              <div className="flex items-center justify-between rounded-ds-md border border-hairline px-3 py-2.5">
                <span className="text-body font-medium text-ink-primary">
                  Overwrite Existing Cells
                </span>
                <Switch
                  checked={bulkOverwrite}
                  onCheckedChange={setBulkOverwrite}
                  aria-label="Overwrite existing cells"
                />
              </div>
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setBulkOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={bulking}>
                Apply Bulk Mark
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Month Audit Log Drawer */}
      <Drawer
        open={auditOpen}
        onOpenChange={setAuditOpen}
        title={`Attendance Audit · ${grid.canteen?.name} (${grid.month})`}
        description="All attendance inserts and edits recorded by Postgres triggers."
        widthClass="max-w-3xl"
      >
        {grid.audit.length === 0 ? (
          <p className="rounded-ds-md border border-hairline py-8 text-center text-small text-ink-muted">
            No attendance edits logged for this canteen and month yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-ds-md border border-hairline">
            <table className="w-full text-left text-small">
              <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                <tr>
                  <th className="px-3 py-2 font-medium">When</th>
                  <th className="px-3 py-2 font-medium">Staff</th>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Change</th>
                  <th className="px-3 py-2 font-medium">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {grid.audit.map((entry) => (
                  <tr key={entry.id}>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <RelativeTimestamp iso={entry.at} />
                    </td>
                    <td className="px-3 py-2 font-medium text-ink-primary">
                      {entry.staff_name ?? entry.staff_id ?? '—'}{' '}
                      {entry.employee_code ? `(${entry.employee_code})` : ''}
                    </td>
                    <td className="px-3 py-2 font-mono tabular-nums">
                      {entry.business_date ?? '—'}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant="outline" className="mr-1.5">
                        {entry.action}
                      </Badge>
                      <span>
                        {entry.old_status ? `${entry.old_status} → ` : ''}
                        <strong>{entry.new_status ?? 'deleted'}</strong>
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-ink-secondary">
                      {entry.actor_username
                        ? `${entry.actor_name ?? ''} (@${entry.actor_username})`
                        : 'System'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Drawer>
    </Card>
  );
}
