import type {
  Alert,
  Attendance,
  AttendanceStatus,
  Canteen,
  LeaveAllocation,
  LeaveType,
  Shift,
  Staff,
  StaffMonthStats,
} from '@gla-canteen/shared';
import { shiftIsoDate } from './manager-helpers';

export interface AttendanceStatusOption {
  value: AttendanceStatus;
  label: string;
  shortLabel: string;
}

export const MANAGER_ATTENDANCE_STATUS_OPTIONS: readonly AttendanceStatusOption[] = [
  { value: 'present', label: 'Present', shortLabel: 'P' },
  { value: 'absent', label: 'Absent', shortLabel: 'A' },
  { value: 'half_day', label: 'Half Day', shortLabel: 'HD' },
  { value: 'leave', label: 'Leave', shortLabel: 'L' },
  { value: 'week_off', label: 'Week Off', shortLabel: 'WO' },
];

export const ALL_ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: 'Present',
  absent: 'Absent',
  half_day: 'Half Day',
  leave: 'Leave',
  week_off: 'Week Off',
  holiday: 'Holiday',
};

export interface AttendanceDraftEntry {
  staff_id: string;
  status: AttendanceStatus;
  leave_type_id: string | null;
  check_in: string | null; // HH:MM or HH:MM:SS
  check_out: string | null; // HH:MM or HH:MM:SS
  overtime_minutes: number;
  note: string;
}

export function normalizeTimeHhMm(raw: string | null | undefined): string {
  if (!raw) return '';
  const match = /^(\d{1,2}):(\d{2})/.exec(raw.trim());
  if (!match) return '';
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return '';
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseTimeToMinutes(raw: string | null | undefined): number | null {
  const clean = normalizeTimeHhMm(raw);
  if (!clean) return null;
  const [hh, mm] = clean.split(':').map(Number);
  if (hh === undefined || mm === undefined) return null;
  return hh * 60 + mm;
}

export function addMinutesToHhMm(raw: string, deltaMinutes: number): string {
  const base = parseTimeToMinutes(raw);
  if (base === null) return '09:00';
  const wrapped = (((base + deltaMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(wrapped / 60);
  const mm = wrapped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Mirrors Postgres `attendance_compute()` overtime calculation:
 * `greatest(0, check_out - shift.end_time)` in whole minutes.
 */
export function computeSuggestedOvertimeMinutes(
  checkOut: string | null | undefined,
  shiftEndTime: string | null | undefined,
): number {
  const outMins = parseTimeToMinutes(checkOut);
  const endMins = parseTimeToMinutes(shiftEndTime);
  if (outMins === null || endMins === null) return 0;
  return Math.max(0, outMins - endMins);
}

export function computeSuggestedLateMinutes(params: {
  checkIn: string | null | undefined;
  shiftStartTime: string | null | undefined;
  graceMinutes: number;
}): number {
  const inMins = parseTimeToMinutes(params.checkIn);
  const startMins = parseTimeToMinutes(params.shiftStartTime);
  if (inMins === null || startMins === null) return 0;
  return Math.max(0, inMins - startMins - Math.max(0, params.graceMinutes));
}

export function formatMinutesDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function computeManagerEditableDates(
  todayBusinessDate: string,
  editWindowDays: number,
): string[] {
  const clampedWindow = Math.max(0, Math.min(30, Math.trunc(editWindowDays)));
  const dates: string[] = [];
  for (let i = 0; i <= clampedWindow; i++) {
    dates.push(shiftIsoDate(todayBusinessDate, -i));
  }
  return dates;
}

export function isDateWithinManagerWindow(
  businessDate: string,
  todayBusinessDate: string,
  editWindowDays: number,
): boolean {
  const earliest = shiftIsoDate(todayBusinessDate, -Math.max(0, Math.trunc(editWindowDays)));
  return businessDate >= earliest && businessDate <= todayBusinessDate;
}

export function filterStaffEmployedOnDate(
  staffList: readonly Staff[],
  businessDate: string,
): Staff[] {
  return staffList.filter(
    (s) => s.is_active && s.joined_on <= businessDate && (!s.left_on || s.left_on >= businessDate),
  );
}

export function computeDayCompletion(params: {
  staffList: readonly Staff[];
  savedRows: readonly Attendance[];
  drafts: Readonly<Record<string, AttendanceDraftEntry>>;
}): {
  markedCount: number;
  totalCount: number;
  pendingCount: number;
  percent: number;
} {
  const totalCount = params.staffList.length;
  if (totalCount === 0) {
    return { markedCount: 0, totalCount: 0, pendingCount: 0, percent: 0 };
  }
  const savedSet = new Set(params.savedRows.map((r) => r.staff_id));
  let markedCount = 0;
  for (const member of params.staffList) {
    if (params.drafts[member.id] || savedSet.has(member.id)) {
      markedCount += 1;
    }
  }
  const pendingCount = Math.max(0, totalCount - markedCount);
  const percent = Math.round((markedCount / totalCount) * 100);
  return { markedCount, totalCount, pendingCount, percent };
}

export interface LeaveBalanceOption {
  leaveType: LeaveType;
  allocated: number;
  used: number;
  remaining: number;
  hasAllocation: boolean;
}

export function buildStaffLeaveBalances(params: {
  staffId: string;
  leaveTypes: readonly LeaveType[];
  allocations: readonly LeaveAllocation[];
  usedLeaveRows: readonly Pick<Attendance, 'staff_id' | 'leave_type_id'>[];
}): LeaveBalanceOption[] {
  const allocMap = new Map<string, number>();
  for (const row of params.allocations) {
    if (row.staff_id === params.staffId) {
      allocMap.set(row.leave_type_id, Number(row.days));
    }
  }

  const usedMap = new Map<string, number>();
  for (const row of params.usedLeaveRows) {
    if (row.staff_id === params.staffId && row.leave_type_id) {
      usedMap.set(row.leave_type_id, (usedMap.get(row.leave_type_id) ?? 0) + 1);
    }
  }

  return params.leaveTypes
    .filter((lt) => lt.is_active)
    .map((lt) => {
      const hasAllocation = allocMap.has(lt.id);
      const allocated = hasAllocation ? (allocMap.get(lt.id) ?? 0) : Number(lt.annual_quota ?? 0);
      const used = usedMap.get(lt.id) ?? 0;
      return {
        leaveType: lt,
        allocated,
        used,
        remaining: Number((allocated - used).toFixed(1)),
        hasAllocation,
      };
    });
}

export function buildDraftFromExistingOrShift(params: {
  staff: Staff;
  shift: Shift | null | undefined;
  existing: Attendance | null | undefined;
}): AttendanceDraftEntry | null {
  const { staff, shift, existing } = params;
  if (!existing) return null;

  return {
    staff_id: staff.id,
    status: existing.status,
    leave_type_id: existing.leave_type_id,
    check_in: normalizeTimeHhMm(existing.check_in) || normalizeTimeHhMm(shift?.start_time) || null,
    check_out: normalizeTimeHhMm(existing.check_out) || normalizeTimeHhMm(shift?.end_time) || null,
    overtime_minutes: existing.overtime_minutes ?? 0,
    note: existing.note ?? '',
  };
}

export function createPresentDraftForStaff(
  staff: Staff,
  shift: Shift | null | undefined,
): AttendanceDraftEntry {
  const start = normalizeTimeHhMm(shift?.start_time) || '08:00';
  const end = normalizeTimeHhMm(shift?.end_time) || '17:00';
  return {
    staff_id: staff.id,
    status: 'present',
    leave_type_id: null,
    check_in: start,
    check_out: end,
    overtime_minutes: 0,
    note: '',
  };
}

export interface AttendanceAnomalyFlag {
  staffId: string;
  staffName: string;
  severity: 'danger' | 'warning';
  reasons: string[];
  source: 'alert' | 'metrics';
}

export function buildAdminAttendanceAnomalies(params: {
  staffList: readonly Staff[];
  monthStats: readonly StaffMonthStats[];
  openAlerts: readonly Alert[];
}): AttendanceAnomalyFlag[] {
  const staffMap = new Map(params.staffList.map((s) => [s.id, s]));
  const flaggedByStaff = new Map<string, AttendanceAnomalyFlag>();

  function ensureFlag(
    staffId: string,
    severity: 'danger' | 'warning',
    source: 'alert' | 'metrics',
  ) {
    const existing = flaggedByStaff.get(staffId);
    if (existing) {
      if (severity === 'danger') existing.severity = 'danger';
      return existing;
    }
    const staff = staffMap.get(staffId);
    const created: AttendanceAnomalyFlag = {
      staffId,
      staffName: staff ? `${staff.name} (${staff.employee_code})` : staffId.slice(0, 8),
      severity,
      reasons: [],
      source,
    };
    flaggedByStaff.set(staffId, created);
    return created;
  }

  for (const alert of params.openAlerts) {
    if (!alert.staff_id) continue;
    const sev = alert.severity === 'critical' || alert.severity === 'high' ? 'danger' : 'warning';
    const target = ensureFlag(alert.staff_id, sev, 'alert');
    target.reasons.push(alert.message);
  }

  for (const st of params.monthStats) {
    if (!st.staff_id) continue;
    const lateCount = Number(st.late_count ?? 0);
    const absentDays = Number(st.absent_days ?? 0);
    const otMins = Number(st.overtime_minutes ?? 0);
    const attPct = st.attendance_pct !== null ? Number(st.attendance_pct) : null;

    if (absentDays >= 3) {
      const target = ensureFlag(st.staff_id, 'danger', 'metrics');
      target.reasons.push(`${absentDays} absent day(s) this month`);
    }
    if (lateCount >= 4) {
      const target = ensureFlag(st.staff_id, 'warning', 'metrics');
      target.reasons.push(`Late ${lateCount} time(s) (${Number(st.late_minutes ?? 0)}m)`);
    }
    if (otMins >= 600) {
      const target = ensureFlag(st.staff_id, 'warning', 'metrics');
      target.reasons.push(`High overtime (${formatMinutesDuration(otMins)})`);
    }
    if (attPct !== null && attPct < 75) {
      const target = ensureFlag(st.staff_id, 'danger', 'metrics');
      target.reasons.push(`Low attendance (${attPct.toFixed(1)}%)`);
    }
  }

  return Array.from(flaggedByStaff.values()).sort((a, b) =>
    a.severity === b.severity
      ? a.staffName.localeCompare(b.staffName)
      : a.severity === 'danger'
        ? -1
        : 1,
  );
}

export function prepareAdminAllAttendanceLists(params: {
  allStaff: readonly Staff[];
  canteenMap: Map<string, Canteen>;
  activeDate: string;
  search: string;
}) {
  const { allStaff, canteenMap, activeDate, search } = params;
  const sorted = [...allStaff].sort((a, b) => {
    const ca = canteenMap.get(a.canteen_id)?.name ?? '';
    const cb = canteenMap.get(b.canteen_id)?.name ?? '';
    return ca.localeCompare(cb) || a.name.localeCompare(b.name);
  });
  const employedOnDate = filterStaffEmployedOnDate(sorted, activeDate);
  const q = search.trim().toLowerCase();
  const matches = (m: Staff) =>
    !q ||
    m.name.toLowerCase().includes(q) ||
    m.employee_code.toLowerCase().includes(q) ||
    (canteenMap.get(m.canteen_id)?.name.toLowerCase() ?? '').includes(q);
  return {
    sortedAllStaff: sorted,
    allStaffIds: sorted.map((s) => s.id),
    employedOnDate,
    employedIds: employedOnDate.map((s) => s.id),
    filteredDayStaff: employedOnDate.filter(matches),
    filteredActiveStaff: sorted.filter((s) => s.is_active).filter(matches),
  };
}
