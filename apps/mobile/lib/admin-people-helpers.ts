import type { Alert, Canteen, Shift, Staff, StaffMonthStats } from '@gla-canteen/shared';

export interface CalendarDayCell {
  key: string;
  day: number | null;
  date: string | null;
  weekday: number; // 0=Sun..6=Sat
  isSunday: boolean;
}

export const CALENDAR_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function buildMonthCalendarCells(monthYm: string): CalendarDayCell[] {
  const [yStr, mStr] = monthYm.split('-');
  const year = Number(yStr || 2026);
  const month = Number(mStr || 1);
  const mm = String(month).padStart(2, '0');
  const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < firstWeekday; i++) {
    cells.push({
      key: `lead-${i}`,
      day: null,
      date: null,
      weekday: i,
      isSunday: i === 0,
    });
  }

  for (let d = 1; d <= dayCount; d++) {
    const dt = new Date(Date.UTC(year, month - 1, d));
    const weekday = dt.getUTCDay();
    const dd = String(d).padStart(2, '0');
    cells.push({
      key: `${year}-${mm}-${dd}`,
      day: d,
      date: `${year}-${mm}-${dd}`,
      weekday,
      isSunday: weekday === 0,
    });
  }

  while (cells.length % 7 !== 0) {
    const weekday = cells.length % 7;
    cells.push({
      key: `trail-${cells.length}`,
      day: null,
      date: null,
      weekday,
      isSunday: weekday === 0,
    });
  }

  return cells;
}

export type AlertBucket = 'active' | 'snoozed' | 'resolved';

export function classifyAlertBucket(
  alert: Pick<Alert, 'resolved_at' | 'snoozed_until'>,
  nowIso = new Date().toISOString(),
): AlertBucket {
  if (alert.resolved_at) return 'resolved';
  if (alert.snoozed_until && alert.snoozed_until > nowIso) return 'snoozed';
  return 'active';
}

export function computeAlertCounts(
  alerts: readonly Pick<Alert, 'resolved_at' | 'snoozed_until'>[],
  nowIso = new Date().toISOString(),
): { active: number; snoozed: number; resolved: number; total: number } {
  let active = 0;
  let snoozed = 0;
  let resolved = 0;
  for (const a of alerts) {
    const bucket = classifyAlertBucket(a, nowIso);
    if (bucket === 'resolved') resolved += 1;
    else if (bucket === 'snoozed') snoozed += 1;
    else active += 1;
  }
  return { active, snoozed, resolved, total: alerts.length };
}

export interface AdminStaffListRow {
  staff: Staff;
  canteenName: string;
  shiftName: string | null;
  attendancePct: number | null;
  punctualityPct: number | null;
  presentDays: number;
  halfDays: number;
  absentDays: number;
  leaveDays: number;
  lateCount: number;
  lateMinutes: number;
  overtimeMinutes: number;
}

export function buildAdminStaffListRows(params: {
  staff: readonly Staff[];
  canteens: readonly Canteen[];
  shifts: readonly Shift[];
  monthStats: readonly StaffMonthStats[];
  canteenFilter: 'all' | string;
  query: string;
}): AdminStaffListRow[] {
  const canteenMap = new Map(params.canteens.map((c) => [c.id, c.name]));
  const shiftMap = new Map(params.shifts.map((s) => [s.id, s.name]));
  const statsMap = new Map(params.monthStats.map((st) => [st.staff_id, st]));
  const qLower = params.query.trim().toLowerCase();

  return params.staff
    .filter((member) => {
      if (params.canteenFilter !== 'all' && member.canteen_id !== params.canteenFilter) {
        return false;
      }
      if (!qLower) return true;
      const canteenName = canteenMap.get(member.canteen_id) ?? '';
      return (
        member.name.toLowerCase().includes(qLower) ||
        member.employee_code.toLowerCase().includes(qLower) ||
        (member.designation ?? '').toLowerCase().includes(qLower) ||
        canteenName.toLowerCase().includes(qLower)
      );
    })
    .map((member) => {
      const st = statsMap.get(member.id);
      return {
        staff: member,
        canteenName: canteenMap.get(member.canteen_id) ?? 'Unknown',
        shiftName: member.shift_id ? (shiftMap.get(member.shift_id) ?? null) : null,
        attendancePct:
          st?.attendance_pct !== null && st?.attendance_pct !== undefined
            ? Number(st.attendance_pct)
            : null,
        punctualityPct:
          st?.punctuality_pct !== null && st?.punctuality_pct !== undefined
            ? Number(st.punctuality_pct)
            : null,
        presentDays: Number(st?.present_days ?? 0),
        halfDays: Number(st?.half_days ?? 0),
        absentDays: Number(st?.absent_days ?? 0),
        leaveDays: Number(st?.leave_days ?? 0),
        lateCount: Number(st?.late_count ?? 0),
        lateMinutes: Number(st?.late_minutes ?? 0),
        overtimeMinutes: Number(st?.overtime_minutes ?? 0),
      };
    });
}
