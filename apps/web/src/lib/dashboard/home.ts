import type { CanteenType, PayrollStatus } from '@gla-canteen/shared';
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadWorkspaceClockContext, shiftIsoDateDays } from '@/lib/workspace/server-time';

export interface HomeCanteenCard {
  id: string;
  name: string;
  type: CanteenType;
  location: string;
  track_stock: boolean;
  is_active: boolean;
  is_locked: boolean;
  locked_at: string | null;
  lock_reason: string | null;
  today_sales: number;
  yesterday_sales: number;
  sales_delta: number;
  sales_delta_pct: number | null;
  today_verified: boolean;
  today_has_sale: boolean;
  unverified_sales_count: number;
  low_stock_count: number;
  critical_stock_count: number;
  staff_expected_count: number;
  attendance_marked_count: number;
  attendance_present_count: number;
  attendance_absent_count: number;
  attendance_completion_pct: number | null;
}

export interface HomeLowStockItem {
  canteen_id: string;
  canteen_name: string;
  item_id: string;
  item_name: string;
  unit_abbr: string;
  quantity: number;
  severity: 'critical' | 'low';
}

export interface HomePendingPayrollRun {
  id: string;
  month: string;
  canteen_id: string | null;
  canteen_name: string;
  status: PayrollStatus;
  payslip_count: number;
  unpaid_count: number;
  total_net_pay: number;
  unpaid_net_pay: number;
}

export interface HomeActiveAlertItem {
  id: string;
  rule_key: string;
  severity: string;
  message: string;
  staff_id: string | null;
  staff_name: string | null;
  employee_code: string | null;
  canteen_id: string | null;
  canteen_name: string | null;
  created_at: string;
}

export interface HomeDashboardPayload {
  todayBusinessDate: string;
  yesterdayBusinessDate: string;
  timezone: string;
  cutoff: number;
  thresholds: {
    lowStockThreshold: number;
    criticalStockThreshold: number;
  };
  summary: {
    totalCanteens: number;
    lockedCanteensCount: number;
    openCanteensCount: number;
    todaySalesTotal: number;
    yesterdaySalesTotal: number;
    salesDeltaAmount: number;
    salesDeltaPct: number | null;
    totalUnverifiedSalesCount: number;
    lowStockCount: number;
    criticalStockCount: number;
    todayAttendanceMarked: number;
    todayAttendanceExpected: number;
    todayAttendancePct: number | null;
    pendingPayrollRunsCount: number;
    unpaidPayslipsCount: number;
    unpaidPayrollTotal: number;
    activeAlertsCount: number;
  };
  canteens: HomeCanteenCard[];
  lowStockItems: HomeLowStockItem[];
  pendingPayrollRuns: HomePendingPayrollRun[];
  activeAlerts: HomeActiveAlertItem[];
}

export interface BuildHomeDashboardInput {
  todayBusinessDate: string;
  yesterdayBusinessDate: string;
  timezone: string;
  cutoff: number;
  lowStockThreshold: number;
  criticalStockThreshold: number;
  nowIso: string;
  canteens: {
    id: string;
    name: string;
    type: CanteenType;
    location: string;
    track_stock: boolean;
    is_active: boolean;
    is_locked: boolean;
    locked_at: string | null;
    lock_reason: string | null;
  }[];
  recentSales: {
    id: string;
    canteen_id: string;
    business_date: string;
    total_amount: number;
    verified_by: string | null;
  }[];
  unverifiedSales: {
    id: string;
    canteen_id: string;
    business_date: string;
  }[];
  stockRows: {
    canteen_id: string;
    item_id: string;
    quantity: number;
  }[];
  items: {
    id: string;
    name: string;
    unit_id: string;
    is_active: boolean;
  }[];
  units: {
    id: string;
    abbreviation: string;
  }[];
  staff: {
    id: string;
    employee_code: string;
    name: string;
    canteen_id: string;
    is_active: boolean;
    joined_on: string;
    left_on: string | null;
  }[];
  todayAttendance: {
    staff_id: string;
    canteen_id: string;
    status: string;
  }[];
  pendingRuns: {
    id: string;
    month: string;
    canteen_id: string | null;
    status: PayrollStatus;
  }[];
  pendingPayslips: {
    id: string;
    run_id: string;
    net_pay: number;
    paid_on: string | null;
  }[];
  unresolvedAlerts: {
    id: string;
    rule_key: string;
    severity: string;
    message: string;
    staff_id: string | null;
    canteen_id: string | null;
    snoozed_until: string | null;
    created_at: string;
  }[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildHomeDashboardMetrics(input: BuildHomeDashboardInput): HomeDashboardPayload {
  const canteenNameById = new Map(input.canteens.map((c) => [c.id, c.name]));
  const trackStockById = new Map(input.canteens.map((c) => [c.id, c.track_stock]));
  const unitAbbrById = new Map(input.units.map((u) => [u.id, u.abbreviation]));
  const itemById = new Map(input.items.map((i) => [i.id, i]));
  const staffById = new Map(input.staff.map((s) => [s.id, s]));

  // Unverified sales count per canteen
  const unverifiedByCanteen = new Map<string, number>();
  for (const s of input.unverifiedSales) {
    unverifiedByCanteen.set(s.canteen_id, (unverifiedByCanteen.get(s.canteen_id) ?? 0) + 1);
  }

  // Low/critical stock items
  const lowStockItems: HomeLowStockItem[] = [];
  const lowCountByCanteen = new Map<string, number>();
  const critCountByCanteen = new Map<string, number>();

  for (const st of input.stockRows) {
    if (!trackStockById.get(st.canteen_id)) continue;
    const item = itemById.get(st.item_id);
    if (!item || !item.is_active) continue;
    const qty = Number(st.quantity);
    if (qty > input.lowStockThreshold) continue;

    const severity: 'critical' | 'low' = qty <= input.criticalStockThreshold ? 'critical' : 'low';
    if (severity === 'critical') {
      critCountByCanteen.set(st.canteen_id, (critCountByCanteen.get(st.canteen_id) ?? 0) + 1);
    } else {
      lowCountByCanteen.set(st.canteen_id, (lowCountByCanteen.get(st.canteen_id) ?? 0) + 1);
    }

    lowStockItems.push({
      canteen_id: st.canteen_id,
      canteen_name: canteenNameById.get(st.canteen_id) ?? 'Unknown',
      item_id: item.id,
      item_name: item.name,
      unit_abbr: unitAbbrById.get(item.unit_id) ?? 'unit',
      quantity: qty,
      severity,
    });
  }

  lowStockItems.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
    return a.quantity - b.quantity || a.item_name.localeCompare(b.item_name);
  });

  // Active staff expected today per canteen
  const activeTodayStaffByCanteen = new Map<string, Set<string>>();
  for (const s of input.staff) {
    if (
      s.is_active &&
      s.joined_on <= input.todayBusinessDate &&
      (!s.left_on || s.left_on >= input.todayBusinessDate)
    ) {
      const set = activeTodayStaffByCanteen.get(s.canteen_id) ?? new Set<string>();
      set.add(s.id);
      activeTodayStaffByCanteen.set(s.canteen_id, set);
    }
  }

  const attTodayByCanteen = new Map<
    string,
    { marked: Set<string>; present: number; absent: number }
  >();
  for (const a of input.todayAttendance) {
    const bucket = attTodayByCanteen.get(a.canteen_id) ?? {
      marked: new Set<string>(),
      present: 0,
      absent: 0,
    };
    bucket.marked.add(a.staff_id);
    if (a.status === 'present' || a.status === 'half_day') bucket.present += 1;
    else if (a.status === 'absent') bucket.absent += 1;
    attTodayByCanteen.set(a.canteen_id, bucket);
  }

  const canteenCards: HomeCanteenCard[] = input.canteens.map((c) => {
    const todaySale = input.recentSales.find(
      (s) => s.canteen_id === c.id && s.business_date === input.todayBusinessDate,
    );
    const yestSale = input.recentSales.find(
      (s) => s.canteen_id === c.id && s.business_date === input.yesterdayBusinessDate,
    );

    const todayVal = Number(todaySale?.total_amount ?? 0);
    const yestVal = Number(yestSale?.total_amount ?? 0);
    const delta = round2(todayVal - yestVal);
    const deltaPct = yestVal > 0 ? Math.round((delta / yestVal) * 1000) / 10 : null;

    const expectedSet = activeTodayStaffByCanteen.get(c.id) ?? new Set<string>();
    const attBucket = attTodayByCanteen.get(c.id);
    const expectedCount = expectedSet.size;
    // Count marked staff belonging to this canteen's active roster (or all marked in canteen)
    const markedCount = attBucket ? attBucket.marked.size : 0;
    const completionPct =
      expectedCount > 0
        ? Math.min(100, Math.round((markedCount / expectedCount) * 1000) / 10)
        : null;

    return {
      id: c.id,
      name: c.name,
      type: c.type,
      location: c.location,
      track_stock: c.track_stock,
      is_active: c.is_active,
      is_locked: c.is_locked,
      locked_at: c.locked_at,
      lock_reason: c.lock_reason,
      today_sales: round2(todayVal),
      yesterday_sales: round2(yestVal),
      sales_delta: delta,
      sales_delta_pct: deltaPct,
      today_verified: Boolean(todaySale?.verified_by),
      today_has_sale: Boolean(todaySale),
      unverified_sales_count: unverifiedByCanteen.get(c.id) ?? 0,
      low_stock_count: lowCountByCanteen.get(c.id) ?? 0,
      critical_stock_count: critCountByCanteen.get(c.id) ?? 0,
      staff_expected_count: expectedCount,
      attendance_marked_count: markedCount,
      attendance_present_count: attBucket?.present ?? 0,
      attendance_absent_count: attBucket?.absent ?? 0,
      attendance_completion_pct: completionPct,
    };
  });

  // Pending payroll runs
  const payslipsByRun = new Map<string, typeof input.pendingPayslips>();
  for (const p of input.pendingPayslips) {
    const arr = payslipsByRun.get(p.run_id) ?? [];
    arr.push(p);
    payslipsByRun.set(p.run_id, arr);
  }

  const pendingPayrollRuns: HomePendingPayrollRun[] = input.pendingRuns.map((run) => {
    const list = payslipsByRun.get(run.id) ?? [];
    const unpaid = list.filter((p) => !p.paid_on);
    const totalNet = round2(list.reduce((acc, p) => acc + Number(p.net_pay), 0));
    const unpaidNet = round2(unpaid.reduce((acc, p) => acc + Number(p.net_pay), 0));
    return {
      id: run.id,
      month: run.month,
      canteen_id: run.canteen_id,
      canteen_name: run.canteen_id
        ? (canteenNameById.get(run.canteen_id) ?? 'Unknown')
        : 'All Canteens',
      status: run.status,
      payslip_count: list.length,
      unpaid_count: unpaid.length,
      total_net_pay: totalNet,
      unpaid_net_pay: unpaidNet,
    };
  });

  // Active (unresolved, non-snoozed) alerts
  const activeAlerts: HomeActiveAlertItem[] = input.unresolvedAlerts
    .filter((a) => !a.snoozed_until || a.snoozed_until <= input.nowIso)
    .map((a) => {
      const st = a.staff_id ? staffById.get(a.staff_id) : undefined;
      return {
        id: a.id,
        rule_key: a.rule_key,
        severity: a.severity,
        message: a.message,
        staff_id: a.staff_id,
        staff_name: st?.name ?? null,
        employee_code: st?.employee_code ?? null,
        canteen_id: a.canteen_id,
        canteen_name: a.canteen_id ? (canteenNameById.get(a.canteen_id) ?? null) : null,
        created_at: a.created_at,
      };
    });

  const todaySalesTotal = round2(canteenCards.reduce((acc, c) => acc + c.today_sales, 0));
  const yesterdaySalesTotal = round2(canteenCards.reduce((acc, c) => acc + c.yesterday_sales, 0));
  const salesDeltaAmount = round2(todaySalesTotal - yesterdaySalesTotal);
  const salesDeltaPct =
    yesterdaySalesTotal > 0
      ? Math.round((salesDeltaAmount / yesterdaySalesTotal) * 1000) / 10
      : null;

  const todayAttendanceMarked = canteenCards.reduce((acc, c) => acc + c.attendance_marked_count, 0);
  const todayAttendanceExpected = canteenCards.reduce((acc, c) => acc + c.staff_expected_count, 0);

  return {
    todayBusinessDate: input.todayBusinessDate,
    yesterdayBusinessDate: input.yesterdayBusinessDate,
    timezone: input.timezone,
    cutoff: input.cutoff,
    thresholds: {
      lowStockThreshold: input.lowStockThreshold,
      criticalStockThreshold: input.criticalStockThreshold,
    },
    summary: {
      totalCanteens: canteenCards.length,
      lockedCanteensCount: canteenCards.filter((c) => c.is_locked).length,
      openCanteensCount: canteenCards.filter((c) => !c.is_locked).length,
      todaySalesTotal,
      yesterdaySalesTotal,
      salesDeltaAmount,
      salesDeltaPct,
      totalUnverifiedSalesCount: input.unverifiedSales.length,
      lowStockCount: lowStockItems.filter((i) => i.severity === 'low').length,
      criticalStockCount: lowStockItems.filter((i) => i.severity === 'critical').length,
      todayAttendanceMarked,
      todayAttendanceExpected,
      todayAttendancePct:
        todayAttendanceExpected > 0
          ? Math.min(100, Math.round((todayAttendanceMarked / todayAttendanceExpected) * 1000) / 10)
          : null,
      pendingPayrollRunsCount: pendingPayrollRuns.length,
      unpaidPayslipsCount: pendingPayrollRuns.reduce((acc, r) => acc + r.unpaid_count, 0),
      unpaidPayrollTotal: round2(pendingPayrollRuns.reduce((acc, r) => acc + r.unpaid_net_pay, 0)),
      activeAlertsCount: activeAlerts.length,
    },
    canteens: canteenCards,
    lowStockItems,
    pendingPayrollRuns,
    activeAlerts,
  };
}

export async function loadHomeDashboardData(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
): Promise<HomeDashboardPayload> {
  const clock = await loadWorkspaceClockContext(supabase);
  const todayBusinessDate = clock.businessDate;
  const yesterdayBusinessDate = shiftIsoDateDays(todayBusinessDate, -1);

  const [
    { data: canteenRows, error: cantErr },
    { data: recentSalesRows, error: recErr },
    { data: unverifiedRows, error: unvErr },
    { data: stockRows, error: stkErr },
    { data: itemRows, error: itemErr },
    { data: unitRows, error: unitErr },
    { data: staffRows, error: stfErr },
    { data: attRows, error: attErr },
    { data: runRows, error: runErr },
    { data: alertRows, error: altErr },
  ] = await Promise.all([
    supabase
      .from('canteens')
      .select('id, name, type, location, track_stock, is_active, is_locked, locked_at, lock_reason')
      .order('type', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('sales')
      .select('id, canteen_id, business_date, total_amount, verified_by')
      .in('business_date', [todayBusinessDate, yesterdayBusinessDate]),
    supabase.from('sales').select('id, canteen_id, business_date').is('verified_by', null),
    supabase.from('stock').select('canteen_id, item_id, quantity'),
    supabase.from('items').select('id, name, unit_id, is_active'),
    supabase.from('units').select('id, abbreviation'),
    supabase
      .from('staff')
      .select('id, employee_code, name, canteen_id, is_active, joined_on, left_on'),
    supabase
      .from('attendance')
      .select('staff_id, canteen_id, status')
      .eq('business_date', todayBusinessDate),
    supabase
      .from('payroll_runs')
      .select('id, month, canteen_id, status')
      .neq('status', 'paid')
      .order('month', { ascending: false }),
    supabase
      .from('alerts')
      .select('id, rule_key, severity, message, staff_id, canteen_id, snoozed_until, created_at')
      .is('resolved_at', null)
      .order('created_at', { ascending: false })
      .limit(50),
  ]);

  if (cantErr) throw new Error(cantErr.message);
  if (recErr) throw new Error(recErr.message);
  if (unvErr) throw new Error(unvErr.message);
  if (stkErr) throw new Error(stkErr.message);
  if (itemErr) throw new Error(itemErr.message);
  if (unitErr) throw new Error(unitErr.message);
  if (stfErr) throw new Error(stfErr.message);
  if (attErr) throw new Error(attErr.message);
  if (runErr) throw new Error(runErr.message);
  if (altErr) throw new Error(altErr.message);

  const pendingRuns = runRows ?? [];
  let pendingPayslips: { id: string; run_id: string; net_pay: number; paid_on: string | null }[] =
    [];
  if (pendingRuns.length > 0) {
    const { data: psRows, error: psErr } = await supabase
      .from('payslips')
      .select('id, run_id, net_pay, paid_on')
      .in(
        'run_id',
        pendingRuns.map((r) => r.id),
      );
    if (psErr) throw new Error(psErr.message);
    pendingPayslips = psRows ?? [];
  }

  return buildHomeDashboardMetrics({
    todayBusinessDate,
    yesterdayBusinessDate,
    timezone: clock.timezone,
    cutoff: clock.cutoff,
    lowStockThreshold: clock.lowStockThreshold,
    criticalStockThreshold: clock.criticalStockThreshold,
    nowIso: new Date().toISOString(),
    canteens: canteenRows ?? [],
    recentSales: recentSalesRows ?? [],
    unverifiedSales: unverifiedRows ?? [],
    stockRows: stockRows ?? [],
    items: itemRows ?? [],
    units: unitRows ?? [],
    staff: staffRows ?? [],
    todayAttendance: attRows ?? [],
    pendingRuns,
    pendingPayslips,
    unresolvedAlerts: alertRows ?? [],
  });
}
