import type {
  Alert,
  AlertRule,
  CanteenDayProductivity,
  StaffMonthStats,
} from '@gla-canteen/shared';
import { normalizeMonthFirstDay } from '@/lib/payroll/helpers';
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadWorkspaceClockContext } from '@/lib/workspace/server-time';
import {
  buildMonthWindow,
  buildStaffTrendSeries,
  computeAbsencePatterns,
  computeCanteenAnalytics,
  computeStaffRankings,
  extractPerformanceThresholds,
  parseAlertFilterStatus,
  parsePerformanceTab,
  shiftMonthFirstDay,
  type AbsentStreakItem,
  type AlertFilterStatus,
  type CanteenComparisonRow,
  type CanteenMonthlyTrendPoint,
  type PayslipCostRef,
  type PerformanceTab,
  type PerformanceThresholdConfig,
  type StaffRankingEntry,
  type StaffScorecardTrendPoint,
  type StaffWeekdayHeatmapRow,
  type WeekdayAbsenceRow,
} from './analytics';

export interface AlertRowView extends Alert {
  staff_name: string | null;
  employee_code: string | null;
  canteen_name: string | null;
  resolved_by_label: string | null;
  is_snoozed: boolean;
}

export interface PerformanceFiltersState {
  tab: PerformanceTab;
  canteenId: 'all' | string;
  month: string; // YYYY-MM-01
  months: 6 | 12;
  designation: 'all' | string;
  staffId: string;
  alertStatus: AlertFilterStatus;
}

export interface PerformanceModulePayload {
  serverBusinessDate: string;
  timezone: string;
  filters: PerformanceFiltersState;
  thresholds: PerformanceThresholdConfig;
  alertRules: AlertRule[];
  canteens: { id: string; name: string; type: string; is_active: boolean }[];
  designations: string[];
  staffOptions: {
    id: string;
    employee_code: string;
    name: string;
    designation: string | null;
    canteen_id: string;
    canteen_name: string;
    is_active: boolean;
  }[];
  selectedStaffProfile: StaffRankingEntry | null;
  selectedStaffTrend: StaffScorecardTrendPoint[];
  rankings: {
    allRanked: StaffRankingEntry[];
    topPerformers: StaffRankingEntry[];
    bottomPerformers: StaffRankingEntry[];
    mostImproved: StaffRankingEntry[];
  };
  canteenComparison: CanteenComparisonRow[];
  monthlyTrends: CanteenMonthlyTrendPoint[];
  dailyProductivitySeries: {
    business_date: string;
    canteen_id: string;
    canteen_name: string;
    total_amount: number;
    staff_present: number;
    sales_per_staff: number | null;
  }[];
  absencePatterns: {
    weekdaySummary: WeekdayAbsenceRow[];
    staffWeekdayMatrix: StaffWeekdayHeatmapRow[];
    streaks: AbsentStreakItem[];
  };
  alerts: AlertRowView[];
  alertCounts: {
    active: number;
    snoozed: number;
    resolved: number;
    total: number;
  };
}

export function parsePerformanceFilters(
  params: { get: (name: string) => string | null },
  serverBusinessDate: string,
  canteens: readonly { id: string }[],
  staffList: readonly {
    id: string;
    canteen_id: string;
    designation: string | null;
    is_active: boolean;
  }[],
): PerformanceFiltersState {
  const tab = parsePerformanceTab(params.get('tab'));
  const month = normalizeMonthFirstDay(params.get('month'), serverBusinessDate);
  const months: 6 | 12 = params.get('months') === '12' ? 12 : 6;
  const rawCanteen = params.get('canteenId');
  const canteenId =
    rawCanteen && rawCanteen !== 'all' && canteens.some((c) => c.id === rawCanteen)
      ? rawCanteen
      : 'all';

  const rawDesig = (params.get('designation') ?? '').trim();
  const designation = rawDesig && rawDesig !== 'all' ? rawDesig : 'all';

  const scopedStaff = staffList.filter(
    (s) =>
      (canteenId === 'all' || s.canteen_id === canteenId) &&
      (designation === 'all' || (s.designation ?? '') === designation),
  );
  const reqStaffId = params.get('staffId');
  const staffId =
    reqStaffId && staffList.some((s) => s.id === reqStaffId)
      ? reqStaffId
      : (scopedStaff.find((s) => s.is_active)?.id ?? scopedStaff[0]?.id ?? staffList[0]?.id ?? '');

  const alertStatus = parseAlertFilterStatus(params.get('alertStatus'));

  return {
    tab,
    canteenId,
    month,
    months,
    designation,
    staffId,
    alertStatus,
  };
}

export async function loadPerformanceModuleData(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  searchParams: { get: (name: string) => string | null },
): Promise<PerformanceModulePayload> {
  const [
    clock,
    { data: graceSetting },
    { data: alertRulesRows, error: rulesErr },
    { data: alertRows, error: alertsErr },
    { data: canteenRows, error: cantErr },
    { data: staffRows, error: staffErr },
    { data: profileRows },
    { data: advancesRows },
    { data: recoveriesRows },
    { data: salaryStructRows },
  ] = await Promise.all([
    loadWorkspaceClockContext(supabase),
    supabase.from('app_settings').select('value').eq('key', 'late_grace_minutes').maybeSingle(),
    supabase.from('alert_rules').select('*').order('key', { ascending: true }),
    supabase.from('alerts').select('*').order('created_at', { ascending: false }).limit(250),
    supabase
      .from('canteens')
      .select('id, name, type, is_active')
      .order('type', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('staff')
      .select('id, employee_code, name, designation, canteen_id, is_active')
      .order('employee_code', { ascending: true }),
    supabase.from('profiles').select('id, username, name'),
    supabase.from('advances').select('id, staff_id, amount'),
    supabase.from('advance_recoveries').select('advance_id, amount'),
    supabase
      .from('salary_structures')
      .select('staff_id, base_salary, effective_from')
      .order('effective_from', { ascending: false }),
  ]);

  if (rulesErr) throw new Error(rulesErr.message);
  if (alertsErr) throw new Error(alertsErr.message);
  if (cantErr) throw new Error(cantErr.message);
  if (staffErr) throw new Error(staffErr.message);

  const canteens = canteenRows ?? [];
  const allStaff = staffRows ?? [];
  const filters = parsePerformanceFilters(searchParams, clock.businessDate, canteens, allStaff);

  const monthWindow = buildMonthWindow(filters.month, filters.months);
  const windowStart = monthWindow[0] ?? shiftMonthFirstDay(filters.month, -5);
  const selectedMonthEndDt = new Date(
    Date.UTC(Number(filters.month.slice(0, 4)), Number(filters.month.slice(5, 7)), 0),
  );
  const windowEnd = `${filters.month.slice(0, 7)}-${String(selectedMonthEndDt.getUTCDate()).padStart(2, '0')}`;

  // Fetch analytics views + attendance + payroll runs over the 6-12 month window
  const [
    { data: statsData, error: statsErr },
    { data: prodData, error: prodErr },
    { data: attData, error: attErr },
    { data: runRows, error: runErr },
    { data: payslipRows, error: payErr },
  ] = await Promise.all([
    supabase
      .from('staff_month_stats')
      .select('*')
      .gte('month', windowStart)
      .lte('month', filters.month),
    supabase
      .from('canteen_day_productivity')
      .select('*')
      .gte('business_date', windowStart)
      .lte('business_date', windowEnd),
    supabase
      .from('attendance')
      .select('staff_id, canteen_id, business_date, status')
      .gte('business_date', windowStart)
      .lte('business_date', windowEnd),
    supabase
      .from('payroll_runs')
      .select('id, month, status')
      .gte('month', windowStart)
      .lte('month', filters.month),
    supabase.from('payslips').select('run_id, canteen_id, gross_pay, pf_employer, esi_employer'),
  ]);

  if (statsErr) throw new Error(statsErr.message);
  if (prodErr) throw new Error(prodErr.message);
  if (attErr) throw new Error(attErr.message);
  if (runErr) throw new Error(runErr.message);
  if (payErr) throw new Error(payErr.message);

  const lateGraceMinutes =
    typeof graceSetting?.value === 'number'
      ? graceSetting.value
      : Number(graceSetting?.value ?? 10);
  const alertRules = alertRulesRows ?? [];
  const thresholds = extractPerformanceThresholds(
    alertRules,
    Number.isFinite(lateGraceMinutes) ? lateGraceMinutes : 10,
  );

  // Advances & latest salary map
  const recoveredByAdv = new Map<string, number>();
  for (const r of recoveriesRows ?? []) {
    recoveredByAdv.set(r.advance_id, (recoveredByAdv.get(r.advance_id) ?? 0) + Number(r.amount));
  }
  const outstandingByStaff = new Map<string, number>();
  for (const adv of advancesRows ?? []) {
    const rem = Math.max(0, Number(adv.amount) - (recoveredByAdv.get(adv.id) ?? 0));
    if (rem > 0) {
      outstandingByStaff.set(adv.staff_id, (outstandingByStaff.get(adv.staff_id) ?? 0) + rem);
    }
  }
  const baseSalaryByStaff = new Map<string, number>();
  for (const st of salaryStructRows ?? []) {
    if (!baseSalaryByStaff.has(st.staff_id)) {
      baseSalaryByStaff.set(st.staff_id, Number(st.base_salary));
    }
  }

  const canteenNames = new Map(canteens.map((c) => [c.id, c.name]));
  const designations = Array.from(
    new Set(allStaff.map((s) => s.designation).filter((d): d is string => Boolean(d))),
  ).sort();

  const filteredStaff = allStaff.filter(
    (s) =>
      (filters.canteenId === 'all' || s.canteen_id === filters.canteenId) &&
      (filters.designation === 'all' || (s.designation ?? '') === filters.designation),
  );
  const filteredStaffSet = new Set(filteredStaff.map((s) => s.id));

  const scopedAttendance = (attData ?? []).filter((a) => filteredStaffSet.has(a.staff_id));
  const statsRows = (statsData ?? []) as StaffMonthStats[];
  const prodRows = (prodData ?? []) as CanteenDayProductivity[];

  const absencePatterns = computeAbsencePatterns({
    attendanceRows: scopedAttendance,
    staff: filteredStaff,
    canteens,
    absentStreakThreshold: thresholds.absent_streak,
  });

  const rankings = computeStaffRankings({
    staff: filteredStaff,
    canteens,
    statsRows,
    selectedMonth: filters.month,
    outstandingByStaff,
    baseSalaryByStaff,
    thresholds,
    streakByStaff: absencePatterns.streakMap,
  });

  // Ensure selectedStaffProfile always resolves even if selected staff has filter change
  const selectedStaffProfile =
    rankings.allRanked.find((r) => r.staff_id === filters.staffId) ??
    computeStaffRankings({
      staff: allStaff.filter((s) => s.id === filters.staffId),
      canteens,
      statsRows,
      selectedMonth: filters.month,
      outstandingByStaff,
      baseSalaryByStaff,
      thresholds,
      streakByStaff: absencePatterns.streakMap,
    }).allRanked[0] ??
    null;

  const selectedStaffTrend = filters.staffId
    ? buildStaffTrendSeries(filters.staffId, monthWindow, statsRows)
    : [];

  // Dedupe payroll cost per (canteen_id, month) preferring paid/finalized runs so multi-run months never double-count
  const statusWeight: Record<string, number> = { draft: 1, finalized: 2, paid: 3 };
  const runById = new Map((runRows ?? []).map((r) => [r.id, r]));
  const costByCanteenMonth = new Map<string, { weight: number; ref: PayslipCostRef }>();
  for (const p of payslipRows ?? []) {
    const run = runById.get(p.run_id);
    if (!run) continue;
    const key = `${p.canteen_id}:${run.month}`;
    const w = statusWeight[run.status] ?? 0;
    const existing = costByCanteenMonth.get(key);
    if (!existing || w >= existing.weight) {
      costByCanteenMonth.set(key, {
        weight: w,
        ref: {
          canteen_id: p.canteen_id,
          month: run.month,
          gross_pay: Number(p.gross_pay),
          pf_employer: Number(p.pf_employer),
          esi_employer: Number(p.esi_employer),
        },
      });
    }
  }
  const payslipCosts: PayslipCostRef[] = Array.from(costByCanteenMonth.values()).map((v) => v.ref);

  const canteenAnalytics = computeCanteenAnalytics({
    canteens,
    staff: filteredStaff,
    statsRows,
    productivityRows: prodRows,
    payslipCosts,
    monthWindow,
    selectedMonth: filters.month,
    scopeCanteenId: filters.canteenId,
  });

  // Alerts enrichment
  const staffMap = new Map(allStaff.map((s) => [s.id, s]));
  const profileMap = new Map((profileRows ?? []).map((p) => [p.id, p]));
  const nowIso = new Date().toISOString();

  let activeCount = 0;
  let snoozedCount = 0;
  let resolvedCount = 0;

  const enrichedAlerts: AlertRowView[] = (alertRows ?? []).map((a) => {
    const isSnoozed = Boolean(!a.resolved_at && a.snoozed_until && a.snoozed_until > nowIso);
    if (a.resolved_at) resolvedCount += 1;
    else if (isSnoozed) snoozedCount += 1;
    else activeCount += 1;

    const st = a.staff_id ? staffMap.get(a.staff_id) : undefined;
    const resolver = a.resolved_by ? profileMap.get(a.resolved_by) : undefined;
    return {
      ...a,
      staff_name: st?.name ?? null,
      employee_code: st?.employee_code ?? null,
      canteen_name: a.canteen_id ? (canteenNames.get(a.canteen_id) ?? null) : null,
      resolved_by_label: resolver ? `${resolver.name} (@${resolver.username})` : null,
      is_snoozed: isSnoozed,
    };
  });

  const visibleAlerts = enrichedAlerts.filter((a) => {
    if (filters.alertStatus === 'active') return !a.resolved_at && !a.is_snoozed;
    if (filters.alertStatus === 'snoozed') return !a.resolved_at && a.is_snoozed;
    if (filters.alertStatus === 'resolved') return Boolean(a.resolved_at);
    return true;
  });

  return {
    serverBusinessDate: clock.businessDate,
    timezone: clock.timezone,
    filters,
    thresholds,
    alertRules,
    canteens,
    designations,
    staffOptions: allStaff.map((s) => ({
      id: s.id,
      employee_code: s.employee_code,
      name: s.name,
      designation: s.designation,
      canteen_id: s.canteen_id,
      canteen_name: canteenNames.get(s.canteen_id) ?? 'Unknown',
      is_active: s.is_active,
    })),
    selectedStaffProfile,
    selectedStaffTrend,
    rankings,
    canteenComparison: canteenAnalytics.comparison,
    monthlyTrends: canteenAnalytics.monthlyTrends,
    dailyProductivitySeries: canteenAnalytics.dailyProductivitySeries,
    absencePatterns: {
      weekdaySummary: absencePatterns.weekdaySummary,
      staffWeekdayMatrix: absencePatterns.staffWeekdayMatrix,
      streaks: absencePatterns.streaks,
    },
    alerts: visibleAlerts,
    alertCounts: {
      active: activeCount,
      snoozed: snoozedCount,
      resolved: resolvedCount,
      total: enrichedAlerts.length,
    },
  };
}
