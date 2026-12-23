import type {
  Canteen,
  DayBasis,
  LineKind,
  PayrollRun,
  PayrollStatus,
  PayslipLine,
  SalaryStructure,
  Staff,
  StatutoryRule,
} from '@gla-canteen/shared';
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadWorkspaceClockContext } from '@/lib/workspace/server-time';
import { normalizeMonthFirstDay, parsePayrollTab, type PayrollSectionTab } from './helpers';

export interface PayrollRunListItem extends PayrollRun {
  canteen_name: string;
}

export interface StaffSalaryHistoryGroup {
  staff_id: string;
  employee_code: string;
  staff_name: string;
  designation: string | null;
  canteen_id: string;
  canteen_name: string;
  is_active: boolean;
  joined_on: string;
  left_on: string | null;
  structures: SalaryStructure[];
}

export interface AdvanceRecoveryHistoryEntry {
  payslip_id: string;
  run_id: string;
  month: string;
  run_status: PayrollStatus;
  amount: number;
  paid_on: string | null;
}

export interface AdvanceScheduleInstallment {
  installment_no: number;
  month: string;
  scheduled_amount: number;
  balance_after: number;
}

export interface AdvanceOverviewRow {
  id: string;
  staff_id: string;
  employee_code: string;
  staff_name: string;
  designation: string | null;
  canteen_id: string;
  canteen_name: string;
  amount: number;
  given_on: string;
  recovery_per_month: number;
  note: string | null;
  recovered_amount: number;
  outstanding_amount: number;
  remaining_installments: number;
  recoveries: AdvanceRecoveryHistoryEntry[];
  schedule: AdvanceScheduleInstallment[];
}

export interface AdvancesOverviewPayload {
  summary: {
    count: number;
    active_count: number;
    total_given: number;
    total_recovered: number;
    total_outstanding: number;
  };
  advances: AdvanceOverviewRow[];
}

export interface PayslipAdvanceRecoveryDetail {
  advance_id: string;
  given_on: string;
  original_amount: number;
  recovered_here: number;
  note: string | null;
}

export interface PayrollRunPayslipRow {
  id: string;
  run_id: string;
  staff_id: string;
  canteen_id: string;
  employee_code: string;
  staff_name: string;
  designation: string | null;
  canteen_name: string;
  month_days: number;
  present_days: number;
  paid_leave_days: number;
  unpaid_days: number;
  overtime_hours: number;
  base_pay: number;
  overtime_pay: number;
  bonus: number;
  other_deductions: number;
  advance_recovery: number;
  pf_employee: number;
  esi_employee: number;
  pf_employer: number;
  esi_employer: number;
  gross_pay: number;
  total_deductions: number;
  net_pay: number;
  paid_on: string | null;
  structure_snapshot: {
    salary_structure?: {
      id?: string;
      base_salary?: number;
      overtime_rate_hour?: number;
      pf_applicable?: boolean;
      esi_applicable?: boolean;
      day_basis?: DayBasis;
      fixed_days?: number | null;
      effective_from?: string;
    };
    pf_rule?: StatutoryRule | null;
    esi_rule?: StatutoryRule | null;
    frozen_at?: string;
  };
  expected_days: number;
  marked_days: number;
  missing_days: number;
  lines: PayslipLine[];
  advance_recoveries: PayslipAdvanceRecoveryDetail[];
}

export interface AttendanceWarningItem {
  staff_id: string;
  employee_code: string;
  name: string;
  canteen_name: string;
  expected_days: number;
  marked_days: number;
  missing_days: number;
}

export interface PayrollRunDetails {
  run: PayrollRun & { canteen_name: string };
  attendance_mode: 'block' | 'warn';
  warnings: AttendanceWarningItem[];
  summary: {
    payslip_count: number;
    paid_count: number;
    unpaid_count: number;
    warnings_count: number;
    total_base_pay: number;
    total_overtime_pay: number;
    total_bonus: number;
    total_gross_pay: number;
    total_pf_employee: number;
    total_esi_employee: number;
    total_pf_employer: number;
    total_esi_employer: number;
    total_advance_recovery: number;
    total_other_deductions: number;
    total_deductions: number;
    total_net_pay: number;
  };
  canteen_totals: {
    canteen_id: string;
    canteen_name: string;
    staff_count: number;
    total_gross_pay: number;
    total_deductions: number;
    total_net_pay: number;
    total_pf_employer: number;
    total_esi_employer: number;
    total_employer_statutory: number;
  }[];
  payslips: PayrollRunPayslipRow[];
}

export interface PayslipDetailPayload {
  payslip: PayrollRunPayslipRow;
  run: PayrollRun;
  staff: Staff;
  canteen: Canteen;
  lines: { id: string; payslip_id: string; kind: LineKind; label: string; amount: number }[];
  advance_recoveries: PayslipAdvanceRecoveryDetail[];
  attendance_breakdown: {
    present: number;
    half_day: number;
    paid_leave: number;
    unpaid_leave: number;
    week_off: number;
    holiday: number;
    absent: number;
    overtime_minutes: number;
  };
}

export interface PayrollFiltersState {
  tab: PayrollSectionTab;
  month: string; // YYYY-MM-01
  canteenId: 'all' | string;
  runId: string;
  q: string;
}

export interface PayrollModulePayload {
  serverBusinessDate: string;
  timezone: string;
  attendanceMode: 'block' | 'warn';
  filters: PayrollFiltersState;
  canteens: Pick<Canteen, 'id' | 'name' | 'type' | 'is_active'>[];
  staffOptions: Pick<
    Staff,
    | 'id'
    | 'employee_code'
    | 'name'
    | 'designation'
    | 'canteen_id'
    | 'is_active'
    | 'joined_on'
    | 'left_on'
  >[];
  runs: PayrollRunListItem[];
  selectedRunDetails: PayrollRunDetails | null;
  salaryGroups: StaffSalaryHistoryGroup[];
  statutoryRules: StatutoryRule[];
  advancesOverview: AdvancesOverviewPayload;
}

export function parsePayrollFilters(
  params: { get: (name: string) => string | null },
  serverBusinessDate: string,
  canteens: readonly Pick<Canteen, 'id'>[],
  runs: readonly Pick<PayrollRun, 'id' | 'month' | 'canteen_id'>[],
): PayrollFiltersState {
  const tab = parsePayrollTab(params.get('tab'));
  const month = normalizeMonthFirstDay(params.get('month'), serverBusinessDate);
  const rawCanteen = params.get('canteenId');
  const canteenId =
    rawCanteen && rawCanteen !== 'all' && canteens.some((c) => c.id === rawCanteen)
      ? rawCanteen
      : 'all';
  const q = (params.get('q') ?? '').trim();

  const requestedRunId = params.get('runId');
  const resolvedRunId =
    requestedRunId && runs.some((r) => r.id === requestedRunId)
      ? requestedRunId
      : (runs.find(
          (r) =>
            r.month === month &&
            (canteenId === 'all' ? r.canteen_id === null : r.canteen_id === canteenId),
        )?.id ??
        runs.find((r) => r.month === month)?.id ??
        runs[0]?.id ??
        '');

  return {
    tab,
    month,
    canteenId,
    runId: resolvedRunId,
    q,
  };
}

export async function loadPayrollModuleData(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  searchParams: { get: (name: string) => string | null },
): Promise<PayrollModulePayload> {
  const [
    clock,
    { data: modeSetting },
    { data: canteenRows, error: cantErr },
    { data: staffRows, error: staffErr },
    { data: structureRows, error: structErr },
    { data: statutoryRows, error: statErr },
    { data: runRows, error: runErr },
  ] = await Promise.all([
    loadWorkspaceClockContext(supabase),
    supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'payroll_unmarked_attendance_mode')
      .maybeSingle(),
    supabase
      .from('canteens')
      .select('id, name, type, is_active')
      .order('type', { ascending: true })
      .order('name', { ascending: true }),
    supabase
      .from('staff')
      .select('id, employee_code, name, designation, canteen_id, is_active, joined_on, left_on')
      .order('employee_code', { ascending: true }),
    supabase.from('salary_structures').select('*').order('effective_from', { ascending: false }),
    supabase
      .from('statutory_rules')
      .select('*')
      .order('code', { ascending: true })
      .order('effective_from', { ascending: false }),
    supabase
      .from('payroll_runs')
      .select('*')
      .order('month', { ascending: false })
      .order('canteen_id', { ascending: true, nullsFirst: true }),
  ]);

  if (cantErr) throw new Error(cantErr.message);
  if (staffErr) throw new Error(staffErr.message);
  if (structErr) throw new Error(structErr.message);
  if (statErr) throw new Error(statErr.message);
  if (runErr) throw new Error(runErr.message);

  const canteens = canteenRows ?? [];
  const canteenNameById = new Map(canteens.map((c) => [c.id, c.name]));

  const runs: PayrollRunListItem[] = (runRows ?? []).map((r) => ({
    ...r,
    canteen_name: r.canteen_id ? (canteenNameById.get(r.canteen_id) ?? 'Unknown') : 'All Canteens',
  }));

  const filters = parsePayrollFilters(searchParams, clock.businessDate, canteens, runs);
  const attendanceMode: 'block' | 'warn' = modeSetting?.value === 'warn' ? 'warn' : 'block';

  const [{ data: advRaw, error: advErr }, runDetailsResult] = await Promise.all([
    supabase.rpc('get_advances_overview', {
      p_canteen_id: filters.canteenId === 'all' ? undefined : filters.canteenId,
    }),
    filters.runId
      ? supabase.rpc('get_payroll_run_details', { p_run_id: filters.runId })
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (advErr) throw new Error(advErr.message);
  if (runDetailsResult.error) throw new Error(runDetailsResult.error.message);

  const structuresByStaff = new Map<string, SalaryStructure[]>();
  for (const s of structureRows ?? []) {
    const arr = structuresByStaff.get(s.staff_id) ?? [];
    arr.push(s);
    structuresByStaff.set(s.staff_id, arr);
  }

  const queryLower = filters.q.toLowerCase();
  const staffList = staffRows ?? [];
  const salaryGroups: StaffSalaryHistoryGroup[] = staffList
    .filter((s) => filters.canteenId === 'all' || s.canteen_id === filters.canteenId)
    .filter((s) => {
      if (!queryLower) return true;
      return (
        s.name.toLowerCase().includes(queryLower) ||
        s.employee_code.toLowerCase().includes(queryLower) ||
        (s.designation ?? '').toLowerCase().includes(queryLower)
      );
    })
    .map((s) => ({
      staff_id: s.id,
      employee_code: s.employee_code,
      staff_name: s.name,
      designation: s.designation,
      canteen_id: s.canteen_id,
      canteen_name: canteenNameById.get(s.canteen_id) ?? 'Unknown',
      is_active: s.is_active,
      joined_on: s.joined_on,
      left_on: s.left_on,
      structures: structuresByStaff.get(s.id) ?? [],
    }));

  const advancesRaw = advRaw as unknown as AdvancesOverviewPayload;
  const advancesFiltered: AdvancesOverviewPayload = {
    summary: advancesRaw.summary,
    advances: queryLower
      ? advancesRaw.advances.filter(
          (a) =>
            a.staff_name.toLowerCase().includes(queryLower) ||
            a.employee_code.toLowerCase().includes(queryLower) ||
            (a.note ?? '').toLowerCase().includes(queryLower),
        )
      : advancesRaw.advances,
  };

  return {
    serverBusinessDate: clock.businessDate,
    timezone: clock.timezone,
    attendanceMode,
    filters,
    canteens,
    staffOptions: staffList,
    runs,
    selectedRunDetails: (runDetailsResult.data as unknown as PayrollRunDetails | null) ?? null,
    salaryGroups,
    statutoryRules: statutoryRows ?? [],
    advancesOverview: advancesFiltered,
  };
}
