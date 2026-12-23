import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ResolveAlertSchema,
  SnoozeAlertSchema,
  type Alert,
  type Attendance,
  type Canteen,
  type Holiday,
  type LeaveAllocation,
  type LineKind,
  type PayrollRun,
  type PayrollStatus,
  type Staff,
  type StaffMonthStats,
} from '@gla-canteen/shared';
import { getMobileSupabaseClient } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

export interface AdvanceRecoveryItem {
  payslip_id: string;
  run_id: string;
  month: string;
  run_status: PayrollStatus;
  amount: number;
  paid_on: string | null;
}

export interface AdvanceOverviewItem {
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
  recoveries: AdvanceRecoveryItem[];
}

export interface AdminPayrollRunItem extends PayrollRun {
  canteen_name: string;
}

export interface AdminPayrollRunPayslipRow {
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
  missing_days: number;
}

export interface AdminPayrollRunDetails {
  run: PayrollRun & { canteen_name: string };
  attendance_mode: 'block' | 'warn';
  warnings: {
    staff_id: string;
    employee_code: string;
    name: string;
    canteen_name: string;
    missing_days: number;
  }[];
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
    total_employer_statutory: number;
  }[];
  payslips: AdminPayrollRunPayslipRow[];
}

export interface AdminPayslipDetailPayload {
  payslip: AdminPayrollRunPayslipRow & { structure_snapshot: Record<string, unknown> };
  run: PayrollRun;
  staff: Staff;
  canteen: Canteen;
  lines: { id: string; payslip_id: string; kind: LineKind; label: string; amount: number }[];
  advance_recoveries: {
    advance_id: string;
    given_on: string;
    original_amount: number;
    recovered_here: number;
    note: string | null;
  }[];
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

export interface AdminAlertItemView extends Alert {
  staff_name: string | null;
  employee_code: string | null;
  canteen_name: string | null;
  resolved_by_label: string | null;
}

export const adminPeopleQueryKeys = {
  staffDirectory: (monthYm: string) => ['admin-people', 'staff-directory', monthYm] as const,
  staffDetail: (staffId: string, monthYm: string) =>
    ['admin-people', 'staff-detail', staffId, monthYm] as const,
  payrollRuns: ['admin-people', 'payroll-runs'] as const,
  payrollRunDetails: (runId: string) => ['admin-people', 'payroll-run', runId] as const,
  payslipDetail: (payslipId: string) => ['admin-people', 'payslip-detail', payslipId] as const,
  alertsInbox: ['admin-people', 'alerts-inbox'] as const,
};

function getMonthBounds(monthYm: string): { monthStart: string; monthEnd: string } {
  const [yStr, mStr] = monthYm.split('-');
  const y = Number(yStr || 2026);
  const m = Number(mStr || 1);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return {
    monthStart: `${y}-${mm}-01`,
    monthEnd: `${y}-${mm}-${String(days).padStart(2, '0')}`,
  };
}

export function useAdminStaffDirectoryQuery(monthYm: string) {
  const { status } = useAuth();
  const monthStart = `${monthYm}-01`;

  return useQuery({
    queryKey: adminPeopleQueryKeys.staffDirectory(monthYm),
    enabled: status === 'authenticated' && Boolean(monthYm),
    staleTime: 30_000,
    queryFn: async (): Promise<{
      staff: Staff[];
      monthStats: StaffMonthStats[];
    }> => {
      const supabase = getMobileSupabaseClient();
      const [staffRes, statsRes] = await Promise.all([
        supabase.from('staff').select('*').order('name'),
        supabase.from('staff_month_stats').select('*').eq('month', monthStart),
      ]);
      if (staffRes.error) throw staffRes.error;
      if (statsRes.error) throw statsRes.error;
      return {
        staff: staffRes.data ?? [],
        monthStats: statsRes.data ?? [],
      };
    },
  });
}

export function useAdminStaffDetailQuery(staffId: string, monthYm: string) {
  const { status } = useAuth();
  const { monthStart, monthEnd } = getMonthBounds(monthYm);
  const year = Number(monthYm.slice(0, 4) || 2026);

  return useQuery({
    queryKey: adminPeopleQueryKeys.staffDetail(staffId, monthYm),
    enabled: status === 'authenticated' && Boolean(staffId) && Boolean(monthYm),
    staleTime: 30_000,
    queryFn: async (): Promise<{
      staff: Staff | null;
      monthStats: StaffMonthStats | null;
      attendanceRows: Attendance[];
      holidays: Holiday[];
      allocations: LeaveAllocation[];
      usedLeaveRows: Pick<Attendance, 'staff_id' | 'leave_type_id'>[];
      advances: AdvanceOverviewItem[];
    }> => {
      const supabase = getMobileSupabaseClient();
      const [staffRes, statsRes, attRes, holRes, allocRes, usedRes, advRes] = await Promise.all([
        supabase.from('staff').select('*').eq('id', staffId).maybeSingle(),
        supabase
          .from('staff_month_stats')
          .select('*')
          .eq('staff_id', staffId)
          .eq('month', monthStart)
          .maybeSingle(),
        supabase
          .from('attendance')
          .select('*')
          .eq('staff_id', staffId)
          .gte('business_date', monthStart)
          .lte('business_date', monthEnd)
          .order('business_date'),
        supabase
          .from('holidays')
          .select('*')
          .gte('holiday_date', monthStart)
          .lte('holiday_date', monthEnd),
        supabase.from('leave_allocations').select('*').eq('staff_id', staffId).eq('year', year),
        supabase
          .from('attendance')
          .select('staff_id, leave_type_id')
          .eq('staff_id', staffId)
          .eq('status', 'leave')
          .gte('business_date', `${year}-01-01`)
          .lte('business_date', `${year}-12-31`),
        supabase.rpc('get_advances_overview'),
      ]);

      if (staffRes.error) throw staffRes.error;
      if (statsRes.error) throw statsRes.error;
      if (attRes.error) throw attRes.error;
      if (holRes.error) throw holRes.error;
      if (allocRes.error) throw allocRes.error;
      if (usedRes.error) throw usedRes.error;
      if (advRes.error) throw advRes.error;

      const advPayload = advRes.data as unknown as { advances?: AdvanceOverviewItem[] } | null;
      const staffAdvances = (advPayload?.advances ?? []).filter((a) => a.staff_id === staffId);

      const staffRow = staffRes.data ?? null;
      const filteredHolidays = (holRes.data ?? []).filter(
        (h) => h.canteen_id === null || h.canteen_id === staffRow?.canteen_id,
      );

      return {
        staff: staffRow,
        monthStats: statsRes.data ?? null,
        attendanceRows: attRes.data ?? [],
        holidays: filteredHolidays,
        allocations: allocRes.data ?? [],
        usedLeaveRows: usedRes.data ?? [],
        advances: staffAdvances,
      };
    },
  });
}

export function useAdminPayrollRunsQuery() {
  const { status, profile } = useAuth();
  return useQuery({
    queryKey: adminPeopleQueryKeys.payrollRuns,
    enabled: status === 'authenticated' && profile?.role === 'super_admin',
    staleTime: 60_000,
    queryFn: async (): Promise<PayrollRun[]> => {
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase
        .from('payroll_runs')
        .select('*')
        .order('month', { ascending: false })
        .order('canteen_id', { ascending: true, nullsFirst: true });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useAdminPayrollRunDetailsQuery(runId: string | null | undefined) {
  const { status, profile } = useAuth();
  return useQuery({
    queryKey: adminPeopleQueryKeys.payrollRunDetails(runId ?? ''),
    enabled: status === 'authenticated' && profile?.role === 'super_admin' && Boolean(runId),
    staleTime: 30_000,
    queryFn: async (): Promise<AdminPayrollRunDetails | null> => {
      if (!runId) return null;
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('get_payroll_run_details', { p_run_id: runId });
      if (error) throw error;
      return data as unknown as AdminPayrollRunDetails;
    },
  });
}

export function useAdminPayslipDetailQuery(payslipId: string | null | undefined) {
  const { status, profile } = useAuth();
  return useQuery({
    queryKey: adminPeopleQueryKeys.payslipDetail(payslipId ?? ''),
    enabled: status === 'authenticated' && profile?.role === 'super_admin' && Boolean(payslipId),
    staleTime: 60_000,
    queryFn: async (): Promise<AdminPayslipDetailPayload | null> => {
      if (!payslipId) return null;
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('get_payslip_detail', {
        p_payslip_id: payslipId,
      });
      if (error) throw error;
      return data as unknown as AdminPayslipDetailPayload;
    },
  });
}

export function useAdminAlertsInboxQuery() {
  const { status } = useAuth();
  return useQuery({
    queryKey: adminPeopleQueryKeys.alertsInbox,
    enabled: status === 'authenticated',
    staleTime: 20_000,
    queryFn: async (): Promise<AdminAlertItemView[]> => {
      const supabase = getMobileSupabaseClient();
      const [alertsRes, staffRes, canteensRes, profilesRes] = await Promise.all([
        supabase.from('alerts').select('*').order('created_at', { ascending: false }).limit(200),
        supabase.from('staff').select('id, name, employee_code'),
        supabase.from('canteens').select('id, name'),
        supabase.from('profiles').select('id, name, username'),
      ]);

      if (alertsRes.error) throw alertsRes.error;
      if (staffRes.error) throw staffRes.error;
      if (canteensRes.error) throw canteensRes.error;

      const staffMap = new Map((staffRes.data ?? []).map((s) => [s.id, s]));
      const canteenMap = new Map((canteensRes.data ?? []).map((c) => [c.id, c.name]));
      const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));

      return (alertsRes.data ?? []).map((a) => {
        const st = a.staff_id ? staffMap.get(a.staff_id) : undefined;
        const resolver = a.resolved_by ? profileMap.get(a.resolved_by) : undefined;
        return {
          ...a,
          staff_name: st?.name ?? null,
          employee_code: st?.employee_code ?? null,
          canteen_name: a.canteen_id ? (canteenMap.get(a.canteen_id) ?? null) : null,
          resolved_by_label: resolver ? `${resolver.name} (@${resolver.username})` : null,
        };
      });
    },
  });
}

export function useEvaluateAlertsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('evaluate_alerts_now');
      if (error) throw error;
      return data as unknown as { created_count?: number; evaluated_rules?: number };
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminPeopleQueryKeys.alertsInbox });
    },
  });
}

export function useResolveAlertMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { alertId: string; note?: string | null }) => {
      const parsed = ResolveAlertSchema.parse({ note: input.note });
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('resolve_alert', {
        p_alert_id: input.alertId,
        p_note: parsed.note ?? undefined,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminPeopleQueryKeys.alertsInbox });
    },
  });
}

export function useSnoozeAlertMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { alertId: string; hours: number }) => {
      const parsed = SnoozeAlertSchema.parse({ hours: input.hours });
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('snooze_alert', {
        p_alert_id: input.alertId,
        p_snooze_hours: parsed.hours,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminPeopleQueryKeys.alertsInbox });
    },
  });
}

export function useReopenAlertMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (alertId: string) => {
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('reopen_alert', { p_alert_id: alertId });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminPeopleQueryKeys.alertsInbox });
    },
  });
}
