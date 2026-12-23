import { describe, expect, it } from 'vitest';
import type {
  Alert,
  Attendance,
  LeaveAllocation,
  LeaveType,
  Shift,
  Staff,
  StaffMonthStats,
} from '@gla-canteen/shared';
import {
  addMinutesToHhMm,
  buildAdminAttendanceAnomalies,
  buildStaffLeaveBalances,
  computeDayCompletion,
  computeManagerEditableDates,
  computeSuggestedLateMinutes,
  computeSuggestedOvertimeMinutes,
  createPresentDraftForStaff,
  isDateWithinManagerWindow,
} from './attendance-helpers';

const SHIFT_MORNING: Shift = {
  id: 'shift-1',
  name: 'Morning',
  start_time: '07:00:00',
  end_time: '15:00:00',
  grace_minutes: 10,
  canteen_id: null,
  is_active: true,
};

const STAFF_1: Staff = {
  id: 'staff-1',
  employee_code: 'EMP-101',
  name: 'Ramesh Sharma',
  phone: null,
  designation: 'Supervisor',
  canteen_id: 'canteen-1',
  shift_id: 'shift-1',
  user_id: null,
  joined_on: '2026-01-01',
  left_on: null,
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
};

const STAFF_2: Staff = {
  ...STAFF_1,
  id: 'staff-2',
  employee_code: 'EMP-102',
  name: 'Suresh Yadav',
};

describe('attendance-helpers', () => {
  it('computes overtime and late minutes relative to shift bounds', () => {
    expect(computeSuggestedOvertimeMinutes('16:30', '15:00:00')).toBe(90);
    expect(computeSuggestedOvertimeMinutes('14:45', '15:00:00')).toBe(0);
    expect(
      computeSuggestedLateMinutes({
        checkIn: '07:25',
        shiftStartTime: '07:00:00',
        graceMinutes: 10,
      }),
    ).toBe(15);
    expect(addMinutesToHhMm('15:00', 30)).toBe('15:30');
  });

  it('builds manager editable dates and checks window membership', () => {
    expect(computeManagerEditableDates('2026-12-21', 2)).toEqual([
      '2026-12-21',
      '2026-12-20',
      '2026-12-19',
    ]);
    expect(isDateWithinManagerWindow('2026-12-19', '2026-12-21', 2)).toBe(true);
    expect(isDateWithinManagerWindow('2026-12-18', '2026-12-21', 2)).toBe(false);
    expect(isDateWithinManagerWindow('2026-12-22', '2026-12-21', 2)).toBe(false);
  });

  it('computes day completion combining saved rows and unsaved drafts', () => {
    const saved = [{ staff_id: 'staff-1' }] as Attendance[];
    const draft = { 'staff-2': createPresentDraftForStaff(STAFF_2, SHIFT_MORNING) };
    expect(
      computeDayCompletion({
        staffList: [STAFF_1, STAFF_2],
        savedRows: saved,
        drafts: {},
      }),
    ).toEqual({ markedCount: 1, totalCount: 2, pendingCount: 1, percent: 50 });

    expect(
      computeDayCompletion({
        staffList: [STAFF_1, STAFF_2],
        savedRows: saved,
        drafts: draft,
      }),
    ).toEqual({ markedCount: 2, totalCount: 2, pendingCount: 0, percent: 100 });
  });

  it('calculates remaining leave balance per leave type', () => {
    const leaveTypes: LeaveType[] = [
      { id: 'lt-1', name: 'Casual', is_paid: true, annual_quota: 10, is_active: true },
      { id: 'lt-2', name: 'Sick', is_paid: true, annual_quota: 6, is_active: true },
    ];
    const allocations: LeaveAllocation[] = [
      { staff_id: 'staff-1', leave_type_id: 'lt-1', year: 2026, days: 8 },
    ];
    const used = [
      { staff_id: 'staff-1', leave_type_id: 'lt-1' },
      { staff_id: 'staff-1', leave_type_id: 'lt-1' },
      { staff_id: 'staff-2', leave_type_id: 'lt-1' },
    ];

    const balances = buildStaffLeaveBalances({
      staffId: 'staff-1',
      leaveTypes,
      allocations,
      usedLeaveRows: used,
    });
    expect(balances[0]).toMatchObject({ allocated: 8, used: 2, remaining: 6, hasAllocation: true });
    expect(balances[1]).toMatchObject({
      allocated: 6,
      used: 0,
      remaining: 6,
      hasAllocation: false,
    });
  });

  it('flags anomalies from open alerts and month metrics', () => {
    const stats: StaffMonthStats[] = [
      {
        staff_id: 'staff-1',
        month: '2026-12-01',
        present_days: 10,
        half_days: 0,
        absent_days: 4,
        leave_days: 0,
        late_count: 5,
        late_minutes: 95,
        overtime_minutes: 620,
        attendance_pct: 71.4,
        punctuality_pct: 50,
      },
    ];
    const alerts: Alert[] = [
      {
        id: 'alert-1',
        rule_key: 'absent_streak',
        staff_id: 'staff-2',
        canteen_id: 'canteen-1',
        severity: 'critical',
        message: '3 consecutive absences',
        dedupe_key: null,
        created_at: '2026-12-21T00:00:00Z',
        resolved_at: null,
        snoozed_until: null,
        resolved_by: null,
        resolution_note: null,
      },
    ];

    const flags = buildAdminAttendanceAnomalies({
      staffList: [STAFF_1, STAFF_2],
      monthStats: stats,
      openAlerts: alerts,
    });
    expect(flags).toHaveLength(2);
    expect(flags[0]?.reasons.length).toBeGreaterThanOrEqual(1);
  });
});
