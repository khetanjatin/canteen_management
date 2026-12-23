import type { AlertRule, CanteenDayProductivity, StaffMonthStats } from '@gla-canteen/shared';

export type PerformanceTab = 'scorecard' | 'rankings' | 'patterns' | 'alerts';
export type AlertFilterStatus = 'active' | 'snoozed' | 'resolved' | 'all';

export interface ThresholdRuleState {
  enabled: boolean;
  notify_email: boolean;
  threshold: number | null;
}

export interface PerformanceThresholdConfig {
  late_grace_minutes: number;
  late_count_month: ThresholdRuleState;
  absent_streak: ThresholdRuleState;
  overtime_spike: ThresholdRuleState;
  advance_ratio: ThresholdRuleState;
}

export interface StaffScorecardTrendPoint {
  month: string;
  monthLabel: string;
  present_days: number;
  half_days: number;
  absent_days: number;
  leave_days: number;
  late_count: number;
  late_minutes: number;
  overtime_minutes: number;
  overtime_hours: number;
  attendance_pct: number | null;
  punctuality_pct: number | null;
}

export interface StaffRankingEntry {
  staff_id: string;
  employee_code: string;
  staff_name: string;
  designation: string | null;
  canteen_id: string;
  canteen_name: string;
  is_active: boolean;
  attendance_pct: number | null;
  punctuality_pct: number | null;
  present_days: number;
  half_days: number;
  absent_days: number;
  leave_days: number;
  late_count: number;
  late_minutes: number;
  overtime_minutes: number;
  overtime_hours: number;
  prev_attendance_pct: number | null;
  prev_punctuality_pct: number | null;
  attendance_delta: number | null;
  punctuality_delta: number | null;
  outstanding_advance: number;
  base_salary: number | null;
  advance_ratio: number | null;
  breached_rules: string[];
  composite_score: number;
}

export interface CanteenComparisonRow {
  canteen_id: string;
  canteen_name: string;
  type: string;
  staff_count: number;
  avg_attendance_pct: number | null;
  avg_punctuality_pct: number | null;
  total_overtime_hours: number;
  total_late_count: number;
  payroll_cost: number;
  sales_total: number;
  cost_vs_sales_pct: number | null;
  stocked_days: number;
  staffed_days_total: number;
  avg_sales_per_staffed_day: number | null;
}

export interface CanteenMonthlyTrendPoint {
  month: string;
  monthLabel: string;
  payroll_cost: number;
  sales_total: number;
  cost_vs_sales_pct: number | null;
  overtime_hours: number;
  staffed_days_total: number;
  avg_sales_per_staffed_day: number | null;
}

export interface WeekdayAbsenceRow {
  weekday: number; // 0 = Sun .. 6 = Sat
  label: string;
  absent_count: number;
  leave_count: number;
  half_day_count: number;
  total_records: number;
  absence_rate_pct: number;
}

export interface StaffWeekdayHeatmapRow {
  staff_id: string;
  employee_code: string;
  staff_name: string;
  canteen_name: string;
  total_absent: number;
  countsByWeekday: [number, number, number, number, number, number, number]; // Mon..Sun counts (0..6 indexed by Sun=0..Sat=6 -> rendered Mon..Sun)
}

export interface AbsentStreakItem {
  staff_id: string;
  employee_code: string;
  staff_name: string;
  canteen_name: string;
  designation: string | null;
  current_streak: number;
  max_streak: number;
  latest_absent_date: string | null;
  breaches_threshold: boolean;
}

export interface StaffDirectoryRef {
  id: string;
  employee_code: string;
  name: string;
  designation: string | null;
  canteen_id: string;
  is_active: boolean;
}

export interface CanteenRef {
  id: string;
  name: string;
  type: string;
}

export interface AttendanceLogRef {
  staff_id: string;
  canteen_id: string;
  business_date: string;
  status: string;
}

export interface PayslipCostRef {
  canteen_id: string;
  month: string;
  gross_pay: number;
  pf_employer: number;
  esi_employer: number;
}

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function parsePerformanceTab(raw: string | null | undefined): PerformanceTab {
  if (raw === 'rankings' || raw === 'patterns' || raw === 'alerts') {
    return raw;
  }
  return 'scorecard';
}

export function parseAlertFilterStatus(raw: string | null | undefined): AlertFilterStatus {
  if (raw === 'snoozed' || raw === 'resolved' || raw === 'all') {
    return raw;
  }
  return 'active';
}

export function formatShortMonthLabel(monthDate: string): string {
  const [yStr, mStr] = monthDate.slice(0, 7).split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return monthDate;
  }
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

export function shiftMonthFirstDay(monthFirstDay: string, deltaMonths: number): string {
  const [yStr, mStr] = monthFirstDay.slice(0, 7).split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  return `${yy}-${mm}-01`;
}

export function buildMonthWindow(endMonthFirstDay: string, countMonths: 6 | 12): string[] {
  const list: string[] = [];
  for (let i = countMonths - 1; i >= 0; i--) {
    list.push(shiftMonthFirstDay(endMonthFirstDay, -i));
  }
  return list;
}

export function extractPerformanceThresholds(
  rules: readonly AlertRule[],
  lateGraceMinutes: number,
): PerformanceThresholdConfig {
  const byKey = new Map(rules.map((r) => [r.key, r]));

  const readNumeric = (key: string, field: string): ThresholdRuleState => {
    const r = byKey.get(key);
    if (!r) {
      return { enabled: false, notify_email: false, threshold: null };
    }
    const cfg = (r.config ?? {}) as Record<string, unknown>;
    const raw = Number(cfg[field]);
    return {
      enabled: r.enabled,
      notify_email: r.notify_email,
      threshold: Number.isFinite(raw) ? raw : null,
    };
  };

  return {
    late_grace_minutes: lateGraceMinutes,
    late_count_month: readNumeric('late_count_month', 'max_late'),
    absent_streak: readNumeric('absent_streak', 'min_streak'),
    overtime_spike: readNumeric('overtime_spike', 'max_overtime_minutes'),
    advance_ratio: readNumeric('advance_ratio', 'max_ratio'),
  };
}

export function buildStaffTrendSeries(
  staffId: string,
  monthWindow: readonly string[],
  statsRows: readonly StaffMonthStats[],
): StaffScorecardTrendPoint[] {
  const byMonth = new Map<string, StaffMonthStats>();
  for (const row of statsRows) {
    if (row.staff_id === staffId && row.month) {
      byMonth.set(row.month, row);
    }
  }

  return monthWindow.map((m) => {
    const row = byMonth.get(m);
    const otMins = Number(row?.overtime_minutes ?? 0);
    return {
      month: m,
      monthLabel: formatShortMonthLabel(m),
      present_days: Number(row?.present_days ?? 0),
      half_days: Number(row?.half_days ?? 0),
      absent_days: Number(row?.absent_days ?? 0),
      leave_days: Number(row?.leave_days ?? 0),
      late_count: Number(row?.late_count ?? 0),
      late_minutes: Number(row?.late_minutes ?? 0),
      overtime_minutes: otMins,
      overtime_hours: Math.round((otMins / 60) * 100) / 100,
      attendance_pct:
        row?.attendance_pct !== null && row?.attendance_pct !== undefined
          ? Number(row.attendance_pct)
          : null,
      punctuality_pct:
        row?.punctuality_pct !== null && row?.punctuality_pct !== undefined
          ? Number(row.punctuality_pct)
          : null,
    };
  });
}

export function computeStaffRankings(params: {
  staff: readonly StaffDirectoryRef[];
  canteens: readonly CanteenRef[];
  statsRows: readonly StaffMonthStats[];
  selectedMonth: string;
  outstandingByStaff: ReadonlyMap<string, number>;
  baseSalaryByStaff: ReadonlyMap<string, number>;
  thresholds: PerformanceThresholdConfig;
  streakByStaff: ReadonlyMap<string, AbsentStreakItem>;
}): {
  allRanked: StaffRankingEntry[];
  topPerformers: StaffRankingEntry[];
  bottomPerformers: StaffRankingEntry[];
  mostImproved: StaffRankingEntry[];
} {
  const {
    staff,
    canteens,
    statsRows,
    selectedMonth,
    outstandingByStaff,
    baseSalaryByStaff,
    thresholds,
    streakByStaff,
  } = params;

  const canteenNames = new Map(canteens.map((c) => [c.id, c.name]));
  const prevMonth = shiftMonthFirstDay(selectedMonth, -1);

  const curMap = new Map<string, StaffMonthStats>();
  const prevMap = new Map<string, StaffMonthStats>();
  for (const r of statsRows) {
    if (!r.staff_id || !r.month) continue;
    if (r.month === selectedMonth) curMap.set(r.staff_id, r);
    else if (r.month === prevMonth) prevMap.set(r.staff_id, r);
  }

  const allRanked: StaffRankingEntry[] = staff.map((s) => {
    const cur = curMap.get(s.id);
    const prev = prevMap.get(s.id);

    const attPct =
      cur?.attendance_pct !== null && cur?.attendance_pct !== undefined
        ? Number(cur.attendance_pct)
        : null;
    const puncPct =
      cur?.punctuality_pct !== null && cur?.punctuality_pct !== undefined
        ? Number(cur.punctuality_pct)
        : null;
    const prevAtt =
      prev?.attendance_pct !== null && prev?.attendance_pct !== undefined
        ? Number(prev.attendance_pct)
        : null;
    const prevPunc =
      prev?.punctuality_pct !== null && prev?.punctuality_pct !== undefined
        ? Number(prev.punctuality_pct)
        : null;

    const lateCount = Number(cur?.late_count ?? 0);
    const lateMinutes = Number(cur?.late_minutes ?? 0);
    const overtimeMinutes = Number(cur?.overtime_minutes ?? 0);
    const absentDays = Number(cur?.absent_days ?? 0);
    const presentDays = Number(cur?.present_days ?? 0);
    const halfDays = Number(cur?.half_days ?? 0);
    const leaveDays = Number(cur?.leave_days ?? 0);

    const outstandingAdv = Math.round((outstandingByStaff.get(s.id) ?? 0) * 100) / 100;
    const baseSalary = baseSalaryByStaff.get(s.id) ?? null;
    const advanceRatio =
      baseSalary && baseSalary > 0 ? Math.round((outstandingAdv / baseSalary) * 1000) / 1000 : null;

    const breached: string[] = [];
    if (
      thresholds.late_count_month.enabled &&
      thresholds.late_count_month.threshold !== null &&
      lateCount >= thresholds.late_count_month.threshold
    ) {
      breached.push(`late_count_month (${lateCount} >= ${thresholds.late_count_month.threshold})`);
    }
    if (
      thresholds.overtime_spike.enabled &&
      thresholds.overtime_spike.threshold !== null &&
      overtimeMinutes >= thresholds.overtime_spike.threshold
    ) {
      breached.push(
        `overtime_spike (${overtimeMinutes}m >= ${thresholds.overtime_spike.threshold}m)`,
      );
    }
    const streakInfo = streakByStaff.get(s.id);
    if (streakInfo?.breaches_threshold) {
      breached.push(
        `absent_streak (${streakInfo.max_streak}d >= ${thresholds.absent_streak.threshold})`,
      );
    }
    if (
      thresholds.advance_ratio.enabled &&
      thresholds.advance_ratio.threshold !== null &&
      advanceRatio !== null &&
      advanceRatio >= thresholds.advance_ratio.threshold
    ) {
      breached.push(
        `advance_ratio (${(advanceRatio * 100).toFixed(0)}% >= ${(thresholds.advance_ratio.threshold * 100).toFixed(0)}%)`,
      );
    }

    const attDelta =
      attPct !== null && prevAtt !== null ? Math.round((attPct - prevAtt) * 10) / 10 : null;
    const puncDelta =
      puncPct !== null && prevPunc !== null ? Math.round((puncPct - prevPunc) * 10) / 10 : null;

    const compositeScore =
      attPct === null && puncPct === null
        ? -1
        : Math.round(((attPct ?? 0) * 0.65 + (puncPct ?? 100) * 0.35 - absentDays * 2) * 10) / 10;

    return {
      staff_id: s.id,
      employee_code: s.employee_code,
      staff_name: s.name,
      designation: s.designation,
      canteen_id: s.canteen_id,
      canteen_name: canteenNames.get(s.canteen_id) ?? 'Unknown',
      is_active: s.is_active,
      attendance_pct: attPct,
      punctuality_pct: puncPct,
      present_days: presentDays,
      half_days: halfDays,
      absent_days: absentDays,
      leave_days: leaveDays,
      late_count: lateCount,
      late_minutes: lateMinutes,
      overtime_minutes: overtimeMinutes,
      overtime_hours: Math.round((overtimeMinutes / 60) * 100) / 100,
      prev_attendance_pct: prevAtt,
      prev_punctuality_pct: prevPunc,
      attendance_delta: attDelta,
      punctuality_delta: puncDelta,
      outstanding_advance: outstandingAdv,
      base_salary: baseSalary,
      advance_ratio: advanceRatio,
      breached_rules: breached,
      composite_score: compositeScore,
    };
  });

  const withData = allRanked.filter((r) => r.composite_score >= 0);
  const topPerformers = [...withData]
    .sort((a, b) => b.composite_score - a.composite_score || a.absent_days - b.absent_days)
    .slice(0, 10);

  const bottomPerformers = [...withData]
    .sort((a, b) => a.composite_score - b.composite_score || b.absent_days - a.absent_days)
    .slice(0, 10);

  const mostImproved = allRanked
    .filter((r) => r.attendance_delta !== null)
    .sort(
      (a, b) =>
        (b.attendance_delta ?? -999) - (a.attendance_delta ?? -999) ||
        (b.punctuality_delta ?? -999) - (a.punctuality_delta ?? -999),
    )
    .slice(0, 10);

  return { allRanked, topPerformers, bottomPerformers, mostImproved };
}

export function computeAbsencePatterns(params: {
  attendanceRows: readonly AttendanceLogRef[];
  staff: readonly StaffDirectoryRef[];
  canteens: readonly CanteenRef[];
  absentStreakThreshold: ThresholdRuleState;
}): {
  weekdaySummary: WeekdayAbsenceRow[];
  staffWeekdayMatrix: StaffWeekdayHeatmapRow[];
  streaks: AbsentStreakItem[];
  streakMap: Map<string, AbsentStreakItem>;
} {
  const { attendanceRows, staff, canteens, absentStreakThreshold } = params;
  const canteenNames = new Map(canteens.map((c) => [c.id, c.name]));

  // Aggregators per weekday 0..6 (Sun..Sat)
  const wAbsent = [0, 0, 0, 0, 0, 0, 0];
  const wLeave = [0, 0, 0, 0, 0, 0, 0];
  const wHalf = [0, 0, 0, 0, 0, 0, 0];
  const wTotal = [0, 0, 0, 0, 0, 0, 0];

  const byStaff = new Map<string, AttendanceLogRef[]>();
  const staffWeekdayAbsent = new Map<
    string,
    [number, number, number, number, number, number, number]
  >();

  for (const row of attendanceRows) {
    const dt = new Date(`${row.business_date}T00:00:00Z`);
    const wd = dt.getUTCDay();
    wTotal[wd] = (wTotal[wd] ?? 0) + 1;
    if (row.status === 'absent') {
      wAbsent[wd] = (wAbsent[wd] ?? 0) + 1;
      const arr = staffWeekdayAbsent.get(row.staff_id) ?? [0, 0, 0, 0, 0, 0, 0];
      arr[wd] = (arr[wd] ?? 0) + 1;
      staffWeekdayAbsent.set(row.staff_id, arr);
    } else if (row.status === 'leave') {
      wLeave[wd] = (wLeave[wd] ?? 0) + 1;
    } else if (row.status === 'half_day') {
      wHalf[wd] = (wHalf[wd] ?? 0) + 1;
    }

    const list = byStaff.get(row.staff_id) ?? [];
    list.push(row);
    byStaff.set(row.staff_id, list);
  }

  // Order Mon(1)..Sat(6), Sun(0)
  const orderedWeekdays = [1, 2, 3, 4, 5, 6, 0];
  const weekdaySummary: WeekdayAbsenceRow[] = orderedWeekdays.map((wd) => {
    const tot = wTotal[wd] ?? 0;
    const abs = wAbsent[wd] ?? 0;
    return {
      weekday: wd,
      label: SHORT_WEEKDAYS[wd] ?? 'Day',
      absent_count: abs,
      leave_count: wLeave[wd] ?? 0,
      half_day_count: wHalf[wd] ?? 0,
      total_records: tot,
      absence_rate_pct: tot > 0 ? Math.round((1000 * abs) / tot) / 10 : 0,
    };
  });

  const staffWeekdayMatrix: StaffWeekdayHeatmapRow[] = staff
    .map((s) => {
      const raw = staffWeekdayAbsent.get(s.id) ?? [0, 0, 0, 0, 0, 0, 0];
      // Store ordered Mon..Sun so table renders directly
      const ordered: [number, number, number, number, number, number, number] = [
        raw[1],
        raw[2],
        raw[3],
        raw[4],
        raw[5],
        raw[6],
        raw[0],
      ];
      const total = ordered.reduce((acc, n) => acc + n, 0);
      return {
        staff_id: s.id,
        employee_code: s.employee_code,
        staff_name: s.name,
        canteen_name: canteenNames.get(s.canteen_id) ?? 'Unknown',
        total_absent: total,
        countsByWeekday: ordered,
      };
    })
    .sort(
      (a, b) => b.total_absent - a.total_absent || a.employee_code.localeCompare(b.employee_code),
    );

  const minStreak =
    absentStreakThreshold.enabled && absentStreakThreshold.threshold !== null
      ? absentStreakThreshold.threshold
      : null;

  const streaks: AbsentStreakItem[] = [];
  const streakMap = new Map<string, AbsentStreakItem>();

  for (const s of staff) {
    const logs = [...(byStaff.get(s.id) ?? [])].sort((a, b) =>
      a.business_date.localeCompare(b.business_date),
    );
    let maxStreak = 0;
    let running = 0;
    let latestAbsent: string | null = null;
    for (const r of logs) {
      if (r.status === 'absent') {
        running += 1;
        latestAbsent = r.business_date;
        if (running > maxStreak) maxStreak = running;
      } else if (r.status !== 'week_off' && r.status !== 'holiday') {
        running = 0;
      }
    }
    let currentStreak = 0;
    for (let i = logs.length - 1; i >= 0; i--) {
      const r = logs[i];
      if (!r) continue;
      if (r.status === 'absent') currentStreak += 1;
      else if (r.status === 'week_off' || r.status === 'holiday') continue;
      else break;
    }

    const item: AbsentStreakItem = {
      staff_id: s.id,
      employee_code: s.employee_code,
      staff_name: s.name,
      canteen_name: canteenNames.get(s.canteen_id) ?? 'Unknown',
      designation: s.designation,
      current_streak: currentStreak,
      max_streak: maxStreak,
      latest_absent_date: latestAbsent,
      breaches_threshold: minStreak !== null ? maxStreak >= minStreak : false,
    };
    streakMap.set(s.id, item);
    if (maxStreak > 0) {
      streaks.push(item);
    }
  }

  streaks.sort((a, b) => b.max_streak - a.max_streak || b.current_streak - a.current_streak);

  return { weekdaySummary, staffWeekdayMatrix, streaks, streakMap };
}

export function computeCanteenAnalytics(params: {
  canteens: readonly CanteenRef[];
  staff: readonly StaffDirectoryRef[];
  statsRows: readonly StaffMonthStats[];
  productivityRows: readonly CanteenDayProductivity[];
  payslipCosts: readonly PayslipCostRef[];
  monthWindow: readonly string[];
  selectedMonth: string;
  scopeCanteenId: 'all' | string;
}): {
  comparison: CanteenComparisonRow[];
  monthlyTrends: CanteenMonthlyTrendPoint[];
  dailyProductivitySeries: {
    business_date: string;
    canteen_id: string;
    canteen_name: string;
    total_amount: number;
    staff_present: number;
    sales_per_staff: number | null;
  }[];
} {
  const {
    canteens,
    staff,
    statsRows,
    productivityRows,
    payslipCosts,
    monthWindow,
    selectedMonth,
    scopeCanteenId,
  } = params;

  const staffToCanteen = new Map(staff.map((s) => [s.id, s.canteen_id]));
  const canteenNameById = new Map(canteens.map((c) => [c.id, c.name]));

  // Comparison across canteens for selectedMonth
  const comparison: CanteenComparisonRow[] = canteens
    .filter((c) => scopeCanteenId === 'all' || c.id === scopeCanteenId)
    .map((c) => {
      const canteenStaff = staff.filter((s) => s.canteen_id === c.id);
      const staffIds = new Set(canteenStaff.map((s) => s.id));
      const monthStats = statsRows.filter(
        (st) => st.month === selectedMonth && st.staff_id && staffIds.has(st.staff_id),
      );

      const attVals = monthStats
        .map((st) => (st.attendance_pct !== null ? Number(st.attendance_pct) : null))
        .filter((v): v is number => v !== null);
      const puncVals = monthStats
        .map((st) => (st.punctuality_pct !== null ? Number(st.punctuality_pct) : null))
        .filter((v): v is number => v !== null);

      const totalOtMinutes = monthStats.reduce(
        (acc, st) => acc + Number(st.overtime_minutes ?? 0),
        0,
      );
      const totalLateCount = monthStats.reduce((acc, st) => acc + Number(st.late_count ?? 0), 0);

      const payrollCost = payslipCosts
        .filter((p) => p.canteen_id === c.id && p.month === selectedMonth)
        .reduce(
          (acc, p) => acc + Number(p.gross_pay) + Number(p.pf_employer) + Number(p.esi_employer),
          0,
        );

      const prodMonth = productivityRows.filter(
        (pr) =>
          pr.canteen_id === c.id && pr.business_date?.slice(0, 7) === selectedMonth.slice(0, 7),
      );
      const salesTotal = prodMonth.reduce((acc, pr) => acc + Number(pr.total_amount ?? 0), 0);
      const staffedDaysTotal = prodMonth.reduce(
        (acc, pr) => acc + Number(pr.staff_present ?? 0),
        0,
      );

      return {
        canteen_id: c.id,
        canteen_name: c.name,
        type: c.type,
        staff_count: canteenStaff.length,
        avg_attendance_pct:
          attVals.length > 0
            ? Math.round((attVals.reduce((a, b) => a + b, 0) / attVals.length) * 10) / 10
            : null,
        avg_punctuality_pct:
          puncVals.length > 0
            ? Math.round((puncVals.reduce((a, b) => a + b, 0) / puncVals.length) * 10) / 10
            : null,
        total_overtime_hours: Math.round((totalOtMinutes / 60) * 100) / 100,
        total_late_count: totalLateCount,
        payroll_cost: Math.round(payrollCost * 100) / 100,
        sales_total: Math.round(salesTotal * 100) / 100,
        cost_vs_sales_pct:
          salesTotal > 0 ? Math.round((payrollCost / salesTotal) * 1000) / 10 : null,
        stocked_days: prodMonth.length,
        staffed_days_total: staffedDaysTotal,
        avg_sales_per_staffed_day:
          staffedDaysTotal > 0 ? Math.round((salesTotal / staffedDaysTotal) * 100) / 100 : null,
      };
    });

  // Multi-month trends (overtime, payroll cost, sales, cost ratio, sales/staffed day)
  const monthlyTrends: CanteenMonthlyTrendPoint[] = monthWindow.map((m) => {
    const ym = m.slice(0, 7);
    const otMins = statsRows
      .filter((st) => {
        if (st.month !== m || !st.staff_id) return false;
        if (scopeCanteenId === 'all') return true;
        return staffToCanteen.get(st.staff_id) === scopeCanteenId;
      })
      .reduce((acc, st) => acc + Number(st.overtime_minutes ?? 0), 0);

    const pCost = payslipCosts
      .filter((p) => p.month === m && (scopeCanteenId === 'all' || p.canteen_id === scopeCanteenId))
      .reduce(
        (acc, p) => acc + Number(p.gross_pay) + Number(p.pf_employer) + Number(p.esi_employer),
        0,
      );

    const prod = productivityRows.filter(
      (pr) =>
        pr.business_date?.slice(0, 7) === ym &&
        (scopeCanteenId === 'all' || pr.canteen_id === scopeCanteenId),
    );
    const salesTotal = prod.reduce((acc, pr) => acc + Number(pr.total_amount ?? 0), 0);
    const staffedTotal = prod.reduce((acc, pr) => acc + Number(pr.staff_present ?? 0), 0);

    return {
      month: m,
      monthLabel: formatShortMonthLabel(m),
      payroll_cost: Math.round(pCost * 100) / 100,
      sales_total: Math.round(salesTotal * 100) / 100,
      cost_vs_sales_pct: salesTotal > 0 ? Math.round((pCost / salesTotal) * 1000) / 10 : null,
      overtime_hours: Math.round((otMins / 60) * 100) / 100,
      staffed_days_total: staffedTotal,
      avg_sales_per_staffed_day:
        staffedTotal > 0 ? Math.round((salesTotal / staffedTotal) * 100) / 100 : null,
    };
  });

  const dailyProductivitySeries = productivityRows
    .filter(
      (pr) =>
        Boolean(pr.business_date && pr.canteen_id) &&
        pr.business_date?.slice(0, 7) === selectedMonth.slice(0, 7) &&
        (scopeCanteenId === 'all' || pr.canteen_id === scopeCanteenId),
    )
    .sort((a, b) => (a.business_date ?? '').localeCompare(b.business_date ?? ''))
    .map((pr) => ({
      business_date: pr.business_date ?? '',
      canteen_id: pr.canteen_id ?? '',
      canteen_name: canteenNameById.get(pr.canteen_id ?? '') ?? 'Unknown',
      total_amount: Number(pr.total_amount ?? 0),
      staff_present: Number(pr.staff_present ?? 0),
      sales_per_staff: pr.sales_per_staff !== null ? Number(pr.sales_per_staff) : null,
    }));

  return { comparison, monthlyTrends, dailyProductivitySeries };
}
