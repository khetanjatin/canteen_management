import type {
  AttendanceStatus,
  Canteen,
  Holiday,
  LeaveType,
  PayrollStatus,
  Shift,
  Staff,
  StaffTransfer,
} from '@gla-canteen/shared';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/pagination';
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadWorkspaceClockContext } from '@/lib/workspace/server-time';
import {
  buildMonthDayColumns,
  computeLeaveBalance,
  getMonthDateBounds,
  normalizeMonthParam,
  parseStaffTab,
  type LeaveBalanceComputeResult,
  type MonthDayColumn,
  type StaffSectionTab,
} from './helpers';

export interface StaffProfileRow extends Staff {
  canteen_name: string;
  shift_name: string | null;
  shift_window: string | null;
  linked_username: string | null;
  linked_user_name: string | null;
}

export interface StaffTransferView extends StaffTransfer {
  from_canteen_name: string | null;
  to_canteen_name: string;
  created_by_label: string | null;
}

export interface ShiftView extends Shift {
  canteen_name: string | null;
  effective_grace_minutes: number;
}

export interface HolidayView extends Holiday {
  canteen_name: string | null;
}

export interface LeaveBalanceStaffRow {
  staff_id: string;
  employee_code: string;
  name: string;
  canteen_id: string;
  canteen_name: string;
  is_active: boolean;
  balances: Record<string, LeaveBalanceComputeResult>;
}

export interface AttendanceCellView {
  id: string;
  staff_id: string;
  canteen_id: string;
  business_date: string;
  status: AttendanceStatus;
  leave_type_id: string | null;
  leave_type_name: string | null;
  check_in: string | null;
  check_out: string | null;
  late_minutes: number;
  early_leave_minutes: number;
  overtime_minutes: number;
  note: string | null;
}

export interface AttendanceAuditEntry {
  id: number;
  row_id: string | null;
  action: string;
  business_date: string | null;
  staff_id: string | null;
  staff_name: string | null;
  employee_code: string | null;
  old_status: string | null;
  new_status: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_username: string | null;
  at: string;
}

export interface StaffFiltersState {
  tab: StaffSectionTab;
  page: number;
  pageSize: number;
  q: string;
  canteenId: 'all' | string;
  status: 'all' | 'active' | 'inactive';
  leaveYear: number;
  attCanteenId: string;
  attMonth: string; // YYYY-MM
  holidayYear: number;
}

export interface StaffModulePayload {
  serverBusinessDate: string;
  timezone: string;
  defaultGraceMinutes: number;
  filters: StaffFiltersState;
  canteens: Pick<Canteen, 'id' | 'name' | 'type' | 'is_locked' | 'lock_reason' | 'is_active'>[];
  shifts: ShiftView[];
  leaveTypes: LeaveType[];
  appUsers: { id: string; username: string; name: string; role: string }[];
  staffPage: {
    items: StaffProfileRow[];
    pagination: PaginationMeta;
  };
  leaveBalances: LeaveBalanceStaffRow[];
  holidays: HolidayView[];
  attendanceGrid: {
    canteen: Pick<Canteen, 'id' | 'name' | 'type' | 'is_locked' | 'lock_reason'> | null;
    month: string;
    days: (MonthDayColumn & { holidayName: string | null })[];
    staffRows: StaffProfileRow[];
    cells: Record<string, AttendanceCellView>;
    payrollStatus: PayrollStatus | null;
    audit: AttendanceAuditEntry[];
  };
}

export function parseStaffModuleFilters(
  params: { get: (name: string) => string | null },
  serverBusinessDate: string,
  canteens: readonly Pick<Canteen, 'id' | 'type' | 'is_active'>[],
): StaffFiltersState {
  const { page, pageSize, q } = parsePaginationParams(params, 12, 50);
  const currentYear = Number(serverBusinessDate.slice(0, 4));
  const rawLeaveYear = Number.parseInt(params.get('leaveYear') ?? '', 10);
  const rawHolidayYear = Number.parseInt(params.get('holidayYear') ?? '', 10);

  const rawCanteenId = params.get('canteenId');
  const canteenId = rawCanteenId && rawCanteenId !== 'all' ? rawCanteenId : 'all';

  const rawStatus = params.get('status');
  const status: StaffFiltersState['status'] =
    rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : 'all';

  const fallbackAttCanteen =
    canteens.find((c) => c.type === 'sub' && c.is_active)?.id ?? canteens[0]?.id ?? '';
  const requestedAttCanteen = params.get('attCanteenId');
  const attCanteenId =
    requestedAttCanteen && canteens.some((c) => c.id === requestedAttCanteen)
      ? requestedAttCanteen
      : fallbackAttCanteen;

  return {
    tab: parseStaffTab(params.get('tab')),
    page,
    pageSize,
    q,
    canteenId,
    status,
    leaveYear:
      Number.isFinite(rawLeaveYear) && rawLeaveYear >= 2000 && rawLeaveYear <= 2100
        ? rawLeaveYear
        : currentYear,
    attCanteenId,
    attMonth: normalizeMonthParam(params.get('attMonth'), serverBusinessDate),
    holidayYear:
      Number.isFinite(rawHolidayYear) && rawHolidayYear >= 2000 && rawHolidayYear <= 2100
        ? rawHolidayYear
        : currentYear,
  };
}

export async function loadStaffModuleData(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  searchParams: { get: (name: string) => string | null },
): Promise<StaffModulePayload> {
  const [
    clock,
    { data: thresholdsRaw },
    { data: canteenRows, error: cantErr },
    { data: shiftRows, error: shiftErr },
    { data: leaveTypeRows, error: ltErr },
    { data: profileRows, error: profErr },
    { data: allStaffRows, error: staffErr },
  ] = await Promise.all([
    loadWorkspaceClockContext(supabase),
    supabase.rpc('get_operational_thresholds'),
    supabase
      .from('canteens')
      .select('id, name, type, is_locked, lock_reason, is_active')
      .order('type', { ascending: false })
      .order('name', { ascending: true }),
    supabase.from('shifts').select('*').order('name', { ascending: true }),
    supabase.from('leave_types').select('*').order('name', { ascending: true }),
    supabase
      .from('profiles')
      .select('id, username, name, role, is_active')
      .eq('is_active', true)
      .order('username', { ascending: true }),
    supabase.from('staff').select('*').order('employee_code', { ascending: true }),
  ]);

  if (cantErr) throw new Error(`Failed loading canteens: ${cantErr.message}`);
  if (shiftErr) throw new Error(`Failed loading shifts: ${shiftErr.message}`);
  if (ltErr) throw new Error(`Failed loading leave types: ${ltErr.message}`);
  if (profErr) throw new Error(`Failed loading profiles: ${profErr.message}`);
  if (staffErr) throw new Error(`Failed loading staff: ${staffErr.message}`);

  const thresholds = (thresholdsRaw ?? {}) as { late_grace_minutes?: number };
  const defaultGraceMinutes = Number(thresholds.late_grace_minutes ?? 10);

  const canteens = canteenRows ?? [];
  const filters = parseStaffModuleFilters(searchParams, clock.businessDate, canteens);
  const canteenMap = new Map(canteens.map((c) => [c.id, c]));
  const shiftMap = new Map((shiftRows ?? []).map((s) => [s.id, s]));
  const profileMap = new Map((profileRows ?? []).map((p) => [p.id, p]));
  const leaveTypes = leaveTypeRows ?? [];
  const leaveTypeMap = new Map(leaveTypes.map((lt) => [lt.id, lt]));

  const shifts: ShiftView[] = (shiftRows ?? []).map((s) => ({
    ...s,
    canteen_name: s.canteen_id ? (canteenMap.get(s.canteen_id)?.name ?? s.canteen_id) : null,
    effective_grace_minutes: s.grace_minutes ?? defaultGraceMinutes,
  }));

  const enrichedAllStaff: StaffProfileRow[] = (allStaffRows ?? []).map((st) => {
    const canteen = canteenMap.get(st.canteen_id);
    const shift = st.shift_id ? shiftMap.get(st.shift_id) : undefined;
    const user = st.user_id ? profileMap.get(st.user_id) : undefined;
    return {
      ...st,
      canteen_name: canteen?.name ?? st.canteen_id,
      shift_name: shift?.name ?? null,
      shift_window: shift ? `${shift.start_time.slice(0, 5)}–${shift.end_time.slice(0, 5)}` : null,
      linked_username: user?.username ?? null,
      linked_user_name: user?.name ?? null,
    };
  });

  // Filtered + paginated staff directory
  const qLower = filters.q.toLowerCase();
  const filteredStaff = enrichedAllStaff.filter((s) => {
    if (filters.canteenId !== 'all' && s.canteen_id !== filters.canteenId) return false;
    if (filters.status === 'active' && !s.is_active) return false;
    if (filters.status === 'inactive' && s.is_active) return false;
    if (qLower) {
      const hay = [
        s.employee_code,
        s.name,
        s.designation ?? '',
        s.phone ?? '',
        s.linked_username ?? '',
        s.canteen_name,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(qLower)) return false;
    }
    return true;
  });

  const staffPagination = buildPaginationMeta(filters.page, filters.pageSize, filteredStaff.length);
  const startIdx = (staffPagination.page - 1) * staffPagination.pageSize;
  const pagedStaff = filteredStaff.slice(startIdx, startIdx + staffPagination.pageSize);

  // Leave allocations & used leave count for leaveYear
  const leaveYearStart = `${filters.leaveYear}-01-01`;
  const leaveYearEnd = `${filters.leaveYear}-12-31`;
  const holidayYearStart = `${filters.holidayYear}-01-01`;
  const holidayYearEnd = `${filters.holidayYear}-12-31`;

  const { monthStart, monthEnd } = getMonthDateBounds(filters.attMonth);

  const [
    { data: allocRows, error: allocErr },
    { data: leaveUsedRows, error: usedErr },
    { data: holidayRows, error: holErr },
    { data: attRows, error: attErr },
    { data: payrollRunRows },
    { data: attAuditRaw },
  ] = await Promise.all([
    supabase
      .from('leave_allocations')
      .select('staff_id, leave_type_id, year, days')
      .eq('year', filters.leaveYear),
    supabase
      .from('attendance')
      .select('staff_id, leave_type_id')
      .eq('status', 'leave')
      .gte('business_date', leaveYearStart)
      .lte('business_date', leaveYearEnd),
    supabase
      .from('holidays')
      .select('*')
      .gte('holiday_date', holidayYearStart)
      .lte('holiday_date', holidayYearEnd)
      .order('holiday_date', { ascending: true }),
    filters.attCanteenId
      ? supabase
          .from('attendance')
          .select('*')
          .eq('canteen_id', filters.attCanteenId)
          .gte('business_date', monthStart)
          .lte('business_date', monthEnd)
      : Promise.resolve({ data: [], error: null }),
    filters.attCanteenId
      ? supabase
          .from('payroll_runs')
          .select('status, canteen_id')
          .eq('month', monthStart)
          .or(`canteen_id.eq.${filters.attCanteenId},canteen_id.is.null`)
      : Promise.resolve({ data: [] }),
    filters.attCanteenId
      ? supabase.rpc('get_attendance_audit_history', {
          p_canteen_id: filters.attCanteenId,
          p_month: monthStart,
          p_limit: 100,
        })
      : Promise.resolve({ data: [] }),
  ]);

  if (allocErr) throw new Error(`Failed loading leave allocations: ${allocErr.message}`);
  if (usedErr) throw new Error(`Failed loading leave usage: ${usedErr.message}`);
  if (holErr) throw new Error(`Failed loading holidays: ${holErr.message}`);
  if (attErr) throw new Error(`Failed loading attendance: ${attErr.message}`);

  // Also fetch month holidays specifically (in case attMonth is a different year than holidayYear)
  const attMonthYear = Number(filters.attMonth.slice(0, 4));
  let attMonthHolidays = holidayRows ?? [];
  if (attMonthYear !== filters.holidayYear) {
    const { data: extraHols } = await supabase
      .from('holidays')
      .select('*')
      .gte('holiday_date', monthStart)
      .lte('holiday_date', monthEnd);
    attMonthHolidays = extraHols ?? [];
  }

  // Build Leave Balances table per staff
  const allocMap = new Map<string, number>();
  for (const a of allocRows ?? []) {
    allocMap.set(`${a.staff_id}:${a.leave_type_id}`, Number(a.days));
  }

  const usedMap = new Map<string, number>();
  for (const u of leaveUsedRows ?? []) {
    if (!u.leave_type_id) continue;
    const key = `${u.staff_id}:${u.leave_type_id}`;
    usedMap.set(key, (usedMap.get(key) ?? 0) + 1);
  }

  const balanceScopeStaff = enrichedAllStaff.filter(
    (s) => filters.canteenId === 'all' || s.canteen_id === filters.canteenId,
  );

  const leaveBalances: LeaveBalanceStaffRow[] = balanceScopeStaff.map((s) => {
    const balances: Record<string, LeaveBalanceComputeResult> = {};
    for (const lt of leaveTypes) {
      const key = `${s.id}:${lt.id}`;
      balances[lt.id] = computeLeaveBalance(allocMap.get(key), usedMap.get(key) ?? 0);
    }
    return {
      staff_id: s.id,
      employee_code: s.employee_code,
      name: s.name,
      canteen_id: s.canteen_id,
      canteen_name: s.canteen_name,
      is_active: s.is_active,
      balances,
    };
  });

  // Attendance grid payload for attCanteenId + attMonth
  const attCanteen = filters.attCanteenId ? (canteenMap.get(filters.attCanteenId) ?? null) : null;

  const holidayDateNameMap = new Map<string, string>();
  for (const h of attMonthHolidays) {
    if (h.canteen_id === null && !holidayDateNameMap.has(h.holiday_date)) {
      holidayDateNameMap.set(h.holiday_date, h.name);
    }
  }
  for (const h of attMonthHolidays) {
    if (h.canteen_id === filters.attCanteenId) {
      holidayDateNameMap.set(h.holiday_date, h.name);
    }
  }

  const days = buildMonthDayColumns(filters.attMonth).map((col) => ({
    ...col,
    holidayName: holidayDateNameMap.get(col.date) ?? null,
  }));

  const attStaffRows = enrichedAllStaff.filter(
    (s) =>
      s.canteen_id === filters.attCanteenId &&
      s.joined_on <= monthEnd &&
      (!s.left_on || s.left_on >= monthStart),
  );

  const cells: Record<string, AttendanceCellView> = {};
  for (const row of attRows ?? []) {
    const lt = row.leave_type_id ? leaveTypeMap.get(row.leave_type_id) : undefined;
    cells[`${row.staff_id}:${row.business_date}`] = {
      id: row.id,
      staff_id: row.staff_id,
      canteen_id: row.canteen_id,
      business_date: row.business_date,
      status: row.status,
      leave_type_id: row.leave_type_id,
      leave_type_name: lt?.name ?? null,
      check_in: row.check_in,
      check_out: row.check_out,
      late_minutes: row.late_minutes,
      early_leave_minutes: row.early_leave_minutes,
      overtime_minutes: row.overtime_minutes,
      note: row.note,
    };
  }

  const lockedPayroll = (payrollRunRows ?? []).find(
    (r) => r.status === 'finalized' || r.status === 'paid',
  );
  const draftPayroll = (payrollRunRows ?? []).find((r) => r.status === 'draft');
  const payrollStatus: PayrollStatus | null = lockedPayroll?.status ?? draftPayroll?.status ?? null;

  const holidays: HolidayView[] = (holidayRows ?? []).map((h) => ({
    ...h,
    canteen_name: h.canteen_id ? (canteenMap.get(h.canteen_id)?.name ?? h.canteen_id) : null,
  }));

  return {
    serverBusinessDate: clock.businessDate,
    timezone: clock.timezone,
    defaultGraceMinutes,
    filters,
    canteens,
    shifts,
    leaveTypes,
    appUsers: (profileRows ?? []).map((p) => ({
      id: p.id,
      username: p.username,
      name: p.name,
      role: p.role,
    })),
    staffPage: {
      items: pagedStaff,
      pagination: staffPagination,
    },
    leaveBalances,
    holidays,
    attendanceGrid: {
      canteen: attCanteen,
      month: filters.attMonth,
      days,
      staffRows: attStaffRows,
      cells,
      payrollStatus,
      audit: Array.isArray(attAuditRaw) ? (attAuditRaw as unknown as AttendanceAuditEntry[]) : [],
    },
  };
}
