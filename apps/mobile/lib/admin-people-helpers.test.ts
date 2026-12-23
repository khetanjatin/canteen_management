import { describe, expect, it } from 'vitest';
import type { Canteen, Shift, Staff, StaffMonthStats } from '@gla-canteen/shared';
import {
  buildAdminStaffListRows,
  buildMonthCalendarCells,
  classifyAlertBucket,
  computeAlertCounts,
} from './admin-people-helpers';

describe('admin-people-helpers', () => {
  it('builds a Sunday-aligned calendar grid for a month', () => {
    // 2026-12-01 is a Tuesday (weekday = 2), 31 days -> 2 leading nulls, 2 trailing nulls = 35 cells
    const cells = buildMonthCalendarCells('2026-12');
    expect(cells).toHaveLength(35);
    expect(cells[0]?.day).toBeNull();
    expect(cells[1]?.day).toBeNull();
    expect(cells[2]).toMatchObject({ day: 1, date: '2026-12-01', weekday: 2, isSunday: false });
    expect(cells[32]).toMatchObject({ day: 31, date: '2026-12-31' });
    expect(cells[33]?.day).toBeNull();
  });

  it('classifies alerts into active, snoozed, and resolved buckets', () => {
    const now = '2026-12-21T10:00:00Z';
    const alerts = [
      { resolved_at: null, snoozed_until: null },
      { resolved_at: null, snoozed_until: '2026-12-22T10:00:00Z' },
      { resolved_at: null, snoozed_until: '2026-12-20T10:00:00Z' }, // expired snooze -> active
      { resolved_at: '2026-12-21T09:00:00Z', snoozed_until: null },
    ];
    expect(classifyAlertBucket(alerts[0]!, now)).toBe('active');
    expect(classifyAlertBucket(alerts[1]!, now)).toBe('snoozed');
    expect(classifyAlertBucket(alerts[2]!, now)).toBe('active');
    expect(classifyAlertBucket(alerts[3]!, now)).toBe('resolved');
    expect(computeAlertCounts(alerts, now)).toEqual({
      active: 2,
      snoozed: 1,
      resolved: 1,
      total: 4,
    });
  });

  it('enriches and filters admin staff list with month attendance metrics', () => {
    const canteens: Canteen[] = [
      {
        id: 'c1',
        legacy_id: null,
        name: 'Block A',
        location: 'Block A',
        contact_number: '111',
        type: 'sub',
        track_stock: true,
        is_locked: false,
        locked_by: null,
        locked_at: null,
        lock_reason: null,
        is_active: true,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];
    const shifts: Shift[] = [
      {
        id: 'sh1',
        name: 'Morning',
        start_time: '07:00:00',
        end_time: '15:00:00',
        grace_minutes: 10,
        canteen_id: null,
        is_active: true,
      },
    ];
    const staff: Staff[] = [
      {
        id: 's1',
        employee_code: 'EMP-101',
        name: 'Ramesh Sharma',
        phone: null,
        designation: 'Supervisor',
        canteen_id: 'c1',
        shift_id: 'sh1',
        user_id: null,
        joined_on: '2026-01-01',
        left_on: null,
        is_active: true,
        created_at: '2026-01-01T00:00:00Z',
      },
    ];
    const stats: StaffMonthStats[] = [
      {
        staff_id: 's1',
        month: '2026-12-01',
        present_days: 18,
        half_days: 1,
        absent_days: 1,
        leave_days: 0,
        late_count: 2,
        late_minutes: 25,
        overtime_minutes: 120,
        attendance_pct: 95.0,
        punctuality_pct: 88.9,
      },
    ];

    const rows = buildAdminStaffListRows({
      staff,
      canteens,
      shifts,
      monthStats: stats,
      canteenFilter: 'c1',
      query: 'emp-101',
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      canteenName: 'Block A',
      shiftName: 'Morning',
      attendancePct: 95.0,
      lateCount: 2,
      overtimeMinutes: 120,
    });
  });
});
