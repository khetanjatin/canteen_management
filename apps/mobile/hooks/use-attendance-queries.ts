import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Alert,
  Attendance,
  Holiday,
  LeaveAllocation,
  LeaveType,
  PayrollStatus,
  Payslip,
  PayslipLine,
  Shift,
  Staff,
  StaffMonthStats,
} from '@gla-canteen/shared';
import {
  enqueueAttendancePayloads,
  flushAttendanceQueue,
  getAttendanceQueueStorageKey,
  isRetriableNetworkError,
  readAttendanceQueue,
  type QueuedAttendanceRecord,
  type RejectedQueueRecord,
} from '@/lib/attendance-queue';
import { createMobileTokenStorage } from '@/lib/secure-storage';
import { getMobileSupabaseClient } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

const mobileStorage = createMobileTokenStorage();

export interface MyPayslipView extends Payslip {
  month: string;
  run_status: PayrollStatus;
  canteen_name: string;
  staff_name: string;
  employee_code: string;
  lines: PayslipLine[];
}

export const attendanceQueryKeys = {
  shifts: ['attendance', 'shifts'] as const,
  leaveTypes: ['attendance', 'leave-types'] as const,
  staff: (canteenId: string) => ['attendance', 'staff', canteenId] as const,
  day: (canteenId: string, date: string) => ['attendance', 'day', canteenId, date] as const,
  holidays: (canteenId: string, date: string) =>
    ['attendance', 'holidays', canteenId, date] as const,
  leaveYear: (canteenId: string, year: number) =>
    ['attendance', 'leave-year', canteenId, year] as const,
  adminMonthSummary: (canteenId: string, monthYm: string) =>
    ['attendance', 'admin-summary', canteenId, monthYm] as const,
  myStaff: (userId: string) => ['self', 'staff', userId] as const,
  myAttendance: (staffId: string, monthYm: string) =>
    ['self', 'attendance', staffId, monthYm] as const,
  myLeaveYear: (staffId: string, year: number) => ['self', 'leave-year', staffId, year] as const,
  myPayslips: (userId: string) => ['self', 'payslips', userId] as const,
};

function getMonthRange(monthYm: string): { monthStart: string; monthEnd: string } {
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

export function useShiftsQuery() {
  const { status } = useAuth();
  return useQuery({
    queryKey: attendanceQueryKeys.shifts,
    enabled: status === 'authenticated',
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Shift[]> => {
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase
        .from('shifts')
        .select('*')
        .eq('is_active', true)
        .order('start_time');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useLeaveTypesQuery() {
  const { status } = useAuth();
  return useQuery({
    queryKey: attendanceQueryKeys.leaveTypes,
    enabled: status === 'authenticated',
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<LeaveType[]> => {
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase
        .from('leave_types')
        .select('*')
        .eq('is_active', true)
        .order('name');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useCanteenStaffQuery(canteenId: string | null | undefined) {
  const { status } = useAuth();
  return useQuery({
    queryKey: attendanceQueryKeys.staff(canteenId ?? ''),
    enabled: status === 'authenticated' && Boolean(canteenId),
    staleTime: 60_000,
    queryFn: async (): Promise<Staff[]> => {
      if (!canteenId) return [];
      const supabase = getMobileSupabaseClient();
      let query = supabase.from('staff').select('*');
      if (canteenId !== 'ALL') {
        query = query.eq('canteen_id', canteenId);
      }
      const { data, error } = await query.order('name');
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useDayAttendanceQuery(canteenId: string | null | undefined, businessDate: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: attendanceQueryKeys.day(canteenId ?? '', businessDate),
    enabled: status === 'authenticated' && Boolean(canteenId) && Boolean(businessDate),
    staleTime: 20_000,
    queryFn: async (): Promise<Attendance[]> => {
      if (!canteenId || !businessDate) return [];
      const supabase = getMobileSupabaseClient();
      let query = supabase.from('attendance').select('*').eq('business_date', businessDate);
      if (canteenId !== 'ALL') {
        query = query.eq('canteen_id', canteenId);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useDayHolidaysQuery(canteenId: string | null | undefined, businessDate: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: attendanceQueryKeys.holidays(canteenId ?? '', businessDate),
    enabled: status === 'authenticated' && Boolean(canteenId) && Boolean(businessDate),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Holiday[]> => {
      if (!canteenId || !businessDate) return [];
      const supabase = getMobileSupabaseClient();
      let query = supabase.from('holidays').select('*').eq('holiday_date', businessDate);
      if (canteenId !== 'ALL') {
        query = query.or(`canteen_id.eq.${canteenId},canteen_id.is.null`);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useCanteenLeaveYearQuery(
  canteenId: string | null | undefined,
  year: number,
  staffIds: readonly string[],
) {
  const { status } = useAuth();
  return useQuery({
    queryKey: attendanceQueryKeys.leaveYear(canteenId ?? '', year),
    enabled: status === 'authenticated' && Boolean(canteenId) && staffIds.length > 0,
    staleTime: 60_000,
    queryFn: async (): Promise<{
      allocations: LeaveAllocation[];
      usedLeaveRows: Pick<Attendance, 'staff_id' | 'leave_type_id'>[];
    }> => {
      if (!canteenId || staffIds.length === 0) {
        return { allocations: [], usedLeaveRows: [] };
      }
      const supabase = getMobileSupabaseClient();
      const [allocRes, usedRes] = await Promise.all([
        supabase
          .from('leave_allocations')
          .select('*')
          .eq('year', year)
          .in('staff_id', [...staffIds]),
        supabase
          .from('attendance')
          .select('staff_id, leave_type_id')
          .eq('status', 'leave')
          .in('staff_id', [...staffIds])
          .gte('business_date', `${year}-01-01`)
          .lte('business_date', `${year}-12-31`),
      ]);
      if (allocRes.error) throw allocRes.error;
      if (usedRes.error) throw usedRes.error;
      return {
        allocations: allocRes.data ?? [],
        usedLeaveRows: usedRes.data ?? [],
      };
    },
  });
}

export function useAdminMonthSummaryQuery(
  canteenId: string | null | undefined,
  monthYm: string,
  staffIds: readonly string[],
) {
  const { status } = useAuth();
  return useQuery({
    queryKey: attendanceQueryKeys.adminMonthSummary(canteenId ?? '', monthYm),
    enabled: status === 'authenticated' && Boolean(canteenId) && Boolean(monthYm),
    staleTime: 30_000,
    queryFn: async (): Promise<{
      monthStats: StaffMonthStats[];
      openAlerts: Alert[];
    }> => {
      if (!canteenId || !monthYm) return { monthStats: [], openAlerts: [] };
      const supabase = getMobileSupabaseClient();
      const monthStart = `${monthYm}-01`;

      const statsPromise =
        staffIds.length > 0
          ? supabase
              .from('staff_month_stats')
              .select('*')
              .eq('month', monthStart)
              .in('staff_id', [...staffIds])
          : Promise.resolve({ data: [] as StaffMonthStats[], error: null });

      let alertsQuery = supabase.from('alerts').select('*').is('resolved_at', null);
      if (canteenId !== 'ALL') {
        alertsQuery = alertsQuery.eq('canteen_id', canteenId);
      }
      const alertsPromise = alertsQuery.order('created_at', { ascending: false }).limit(50);

      const [statsRes, alertsRes] = await Promise.all([statsPromise, alertsPromise]);
      if (statsRes.error) throw statsRes.error;
      if (alertsRes.error) throw alertsRes.error;

      return {
        monthStats: statsRes.data ?? [],
        openAlerts: alertsRes.data ?? [],
      };
    },
  });
}

export function useMyStaffProfileQuery() {
  const { status, profile } = useAuth();
  return useQuery({
    queryKey: attendanceQueryKeys.myStaff(profile?.id ?? ''),
    enabled: status === 'authenticated' && Boolean(profile?.id),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Staff | null> => {
      if (!profile?.id) return null;
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase
        .from('staff')
        .select('*')
        .eq('user_id', profile.id)
        .maybeSingle();
      if (error) throw error;
      return data ?? null;
    },
  });
}

export function useMyAttendanceMonthQuery(staffId: string | null | undefined, monthYm: string) {
  const { status } = useAuth();
  const { monthStart, monthEnd } = getMonthRange(monthYm);
  const year = Number(monthYm.slice(0, 4) || 2026);

  const attQuery = useQuery({
    queryKey: attendanceQueryKeys.myAttendance(staffId ?? '', monthYm),
    enabled: status === 'authenticated' && Boolean(staffId),
    staleTime: 30_000,
    queryFn: async (): Promise<Attendance[]> => {
      if (!staffId) return [];
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase
        .from('attendance')
        .select('*')
        .eq('staff_id', staffId)
        .gte('business_date', monthStart)
        .lte('business_date', monthEnd)
        .order('business_date', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const leaveQuery = useQuery({
    queryKey: attendanceQueryKeys.myLeaveYear(staffId ?? '', year),
    enabled: status === 'authenticated' && Boolean(staffId),
    staleTime: 60_000,
    queryFn: async (): Promise<{
      allocations: LeaveAllocation[];
      usedLeaveRows: Pick<Attendance, 'staff_id' | 'leave_type_id'>[];
    }> => {
      if (!staffId) return { allocations: [], usedLeaveRows: [] };
      const supabase = getMobileSupabaseClient();
      const [allocRes, usedRes] = await Promise.all([
        supabase.from('leave_allocations').select('*').eq('staff_id', staffId).eq('year', year),
        supabase
          .from('attendance')
          .select('staff_id, leave_type_id')
          .eq('staff_id', staffId)
          .eq('status', 'leave')
          .gte('business_date', `${year}-01-01`)
          .lte('business_date', `${year}-12-31`),
      ]);
      if (allocRes.error) throw allocRes.error;
      if (usedRes.error) throw usedRes.error;
      return {
        allocations: allocRes.data ?? [],
        usedLeaveRows: usedRes.data ?? [],
      };
    },
  });

  return { attQuery, leaveQuery };
}

export function useMyPayslipsQuery() {
  const { status, profile } = useAuth();
  return useQuery({
    queryKey: attendanceQueryKeys.myPayslips(profile?.id ?? ''),
    enabled: status === 'authenticated' && Boolean(profile?.id),
    staleTime: 60_000,
    queryFn: async (): Promise<MyPayslipView[]> => {
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('get_my_payslips');
      if (error) throw error;
      return Array.isArray(data) ? (data as unknown as MyPayslipView[]) : [];
    },
  });
}

export function useAttendanceRetrySubmission(canteenId: string | null | undefined) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [queuedItems, setQueuedItems] = useState<QueuedAttendanceRecord[]>([]);
  const [rejectedItems, setRejectedItems] = useState<RejectedQueueRecord[]>([]);
  const [isFlushing, setIsFlushing] = useState(false);

  const storageKey = profile?.id ? getAttendanceQueueStorageKey(profile.id) : null;

  const invalidateAttendanceCaches = useCallback(
    (businessDate?: string) => {
      if (!canteenId) return;
      if (canteenId === 'ALL') {
        void queryClient.invalidateQueries({ queryKey: ['attendance', 'day'] });
        void queryClient.invalidateQueries({ queryKey: ['attendance', 'leave-year'] });
        void queryClient.invalidateQueries({ queryKey: ['attendance', 'admin-summary'] });
        void queryClient.invalidateQueries({ queryKey: ['self', 'attendance'] });
        return;
      }
      if (businessDate) {
        void queryClient.invalidateQueries({
          queryKey: attendanceQueryKeys.day(canteenId, businessDate),
        });
      } else {
        void queryClient.invalidateQueries({ queryKey: ['attendance', 'day', canteenId] });
      }
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'leave-year', canteenId] });
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'admin-summary', canteenId] });
      void queryClient.invalidateQueries({ queryKey: ['self', 'attendance'] });
    },
    [canteenId, queryClient],
  );

  const submitSinglePayload = useCallback(async (payload: QueuedAttendanceRecord['payload']) => {
    const supabase = getMobileSupabaseClient();
    const { error } = await supabase
      .from('attendance')
      .upsert(payload, { onConflict: 'staff_id,business_date' });
    if (error) throw error;
  }, []);

  const flushQueueNow = useCallback(async () => {
    if (!storageKey || isFlushing) return { succeededCount: 0, remainingCount: 0 };
    setIsFlushing(true);
    try {
      const res = await flushAttendanceQueue({
        storage: mobileStorage,
        storageKey,
        submitOne: submitSinglePayload,
      });
      setQueuedItems(res.remaining);
      if (res.rejected.length > 0) {
        setRejectedItems(res.rejected);
      }
      if (res.succeededCount > 0) {
        invalidateAttendanceCaches();
      }
      return { succeededCount: res.succeededCount, remainingCount: res.remaining.length };
    } finally {
      setIsFlushing(false);
    }
  }, [invalidateAttendanceCaches, isFlushing, storageKey, submitSinglePayload]);

  useEffect(() => {
    let mounted = true;
    async function hydrateAndFlush() {
      if (!storageKey) return;
      const existing = await readAttendanceQueue(mobileStorage, storageKey);
      if (!mounted) return;
      setQueuedItems(existing);
      if (existing.length > 0) {
        const res = await flushAttendanceQueue({
          storage: mobileStorage,
          storageKey,
          submitOne: submitSinglePayload,
        });
        if (!mounted) return;
        setQueuedItems(res.remaining);
        if (res.rejected.length > 0) {
          setRejectedItems(res.rejected);
        }
        if (res.succeededCount > 0) {
          invalidateAttendanceCaches();
        }
      }
    }
    void hydrateAndFlush();
    return () => {
      mounted = false;
    };
  }, [invalidateAttendanceCaches, storageKey, submitSinglePayload]);

  const submitBatch = useCallback(
    async (
      payloads: readonly QueuedAttendanceRecord['payload'][],
      businessDate: string,
    ): Promise<{ savedCount: number; queuedCount: number }> => {
      if (payloads.length === 0) return { savedCount: 0, queuedCount: 0 };
      const supabase = getMobileSupabaseClient();
      const { error } = await supabase
        .from('attendance')
        .upsert([...payloads], { onConflict: 'staff_id,business_date' });

      if (!error) {
        invalidateAttendanceCaches(businessDate);
        if (storageKey) {
          // Remove any previously queued item for the same (staff_id, business_date)
          const current = await readAttendanceQueue(mobileStorage, storageKey);
          const keysSaved = new Set(payloads.map((p) => `${p.staff_id}:${p.business_date}`));
          const filtered = current.filter((item) => !keysSaved.has(item.idempotencyKey));
          if (filtered.length !== current.length) {
            if (filtered.length === 0) {
              await mobileStorage.removeItem(storageKey);
            } else {
              await mobileStorage.setItem(storageKey, JSON.stringify(filtered));
            }
            setQueuedItems(filtered);
          }
        }
        return { savedCount: payloads.length, queuedCount: 0 };
      }

      if (isRetriableNetworkError(error) && storageKey) {
        const nextQueue = await enqueueAttendancePayloads({
          storage: mobileStorage,
          storageKey,
          payloads,
          lastError: error instanceof Error ? error.message : 'Network error',
        });
        setQueuedItems(nextQueue);
        return { savedCount: 0, queuedCount: payloads.length };
      }

      throw error;
    },
    [invalidateAttendanceCaches, storageKey],
  );

  return {
    queuedItems,
    rejectedItems,
    isFlushing,
    submitBatch,
    flushQueueNow,
    dismissRejected: () => setRejectedItems([]),
  };
}
