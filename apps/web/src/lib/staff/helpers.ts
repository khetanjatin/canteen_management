import type { AttendanceStatus } from '@gla-canteen/shared';

export type StaffSectionTab = 'directory' | 'attendance' | 'leaves' | 'shifts' | 'holidays';

export interface MonthDayColumn {
  day: number;
  date: string; // YYYY-MM-DD
  weekday: number; // 0 = Sun .. 6 = Sat
  weekdayShort: string;
  isSunday: boolean;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTH_RE = /^\d{4}-\d{2}$/;

export function parseStaffTab(raw: string | null | undefined): StaffSectionTab {
  if (raw === 'attendance' || raw === 'leaves' || raw === 'shifts' || raw === 'holidays') {
    return raw;
  }
  return 'directory';
}

export function normalizeMonthParam(
  raw: string | null | undefined,
  fallbackBusinessDate: string,
): string {
  if (raw && MONTH_RE.test(raw)) {
    return raw;
  }
  return fallbackBusinessDate.slice(0, 7);
}

export function getMonthDateBounds(monthYyyyMm: string): {
  monthStart: string;
  monthEnd: string;
  dayCount: number;
} {
  const [yStr, mStr] = monthYyyyMm.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  const dd = String(dayCount).padStart(2, '0');
  return {
    monthStart: `${year}-${mm}-01`,
    monthEnd: `${year}-${mm}-${dd}`,
    dayCount,
  };
}

export function buildMonthDayColumns(monthYyyyMm: string): MonthDayColumn[] {
  const [yStr, mStr] = monthYyyyMm.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const { dayCount } = getMonthDateBounds(monthYyyyMm);
  const mm = String(month).padStart(2, '0');

  const cols: MonthDayColumn[] = [];
  for (let d = 1; d <= dayCount; d++) {
    const dt = new Date(Date.UTC(year, month - 1, d));
    const weekday = dt.getUTCDay();
    const dd = String(d).padStart(2, '0');
    cols.push({
      day: d,
      date: `${year}-${mm}-${dd}`,
      weekday,
      weekdayShort: WEEKDAY_NAMES[weekday] ?? 'Day',
      isSunday: weekday === 0,
    });
  }
  return cols;
}

export function filterDatesByWeekdays(monthYyyyMm: string, weekdays: readonly number[]): string[] {
  const set = new Set(weekdays);
  return buildMonthDayColumns(monthYyyyMm)
    .filter((c) => set.has(c.weekday))
    .map((c) => c.date);
}

export interface LeaveBalanceComputeResult {
  allocated: number;
  used: number;
  remaining: number;
  hasAllocationRow: boolean;
}

export function computeLeaveBalance(
  allocatedDays: number | null | undefined,
  usedDays: number,
): LeaveBalanceComputeResult {
  const hasAllocationRow = allocatedDays !== null && allocatedDays !== undefined;
  const allocated = hasAllocationRow ? Number(allocatedDays) : 0;
  const used = Number(usedDays || 0);
  return {
    allocated,
    used,
    remaining: Number((allocated - used).toFixed(1)),
    hasAllocationRow,
  };
}

export const ATTENDANCE_STATUS_SHORT: Record<AttendanceStatus, string> = {
  present: 'P',
  absent: 'A',
  half_day: 'HD',
  leave: 'L',
  week_off: 'WO',
  holiday: 'H',
};
