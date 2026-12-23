import { describe, expect, it } from 'vitest';

import {
  ATTENDANCE_STATUS_SHORT,
  buildMonthDayColumns,
  computeLeaveBalance,
  filterDatesByWeekdays,
  getMonthDateBounds,
  normalizeMonthParam,
  parseStaffTab,
} from './helpers';
import { parseStaffModuleFilters } from './server';

describe('staff helpers', () => {
  it('normalizes tabs safely', () => {
    expect(parseStaffTab('attendance')).toBe('attendance');
    expect(parseStaffTab('holidays')).toBe('holidays');
    expect(parseStaffTab('unknown')).toBe('directory');
    expect(parseStaffTab(undefined)).toBe('directory');
  });

  it('normalizes month parameter using fallback business date', () => {
    expect(normalizeMonthParam('2026-02', '2026-12-21')).toBe('2026-02');
    expect(normalizeMonthParam('invalid', '2026-12-21')).toBe('2026-12');
    expect(normalizeMonthParam(undefined, '2026-07-04')).toBe('2026-07');
  });

  it('computes month bounds accurately including leap years', () => {
    expect(getMonthDateBounds('2026-02')).toEqual({
      monthStart: '2026-02-01',
      monthEnd: '2026-02-28',
      dayCount: 28,
    });
    expect(getMonthDateBounds('2024-02')).toEqual({
      monthStart: '2024-02-01',
      monthEnd: '2024-02-29',
      dayCount: 29,
    });
    expect(getMonthDateBounds('2026-12')).toEqual({
      monthStart: '2026-12-01',
      monthEnd: '2026-12-31',
      dayCount: 31,
    });
  });

  it('builds month day columns with UTC weekday indexes', () => {
    const cols = buildMonthDayColumns('2026-12');
    expect(cols).toHaveLength(31);
    expect(cols[0]).toEqual({
      date: '2026-12-01',
      day: 1,
      weekdayShort: 'Tue',
      weekday: 2,
      isSunday: false,
    });
    expect(cols[5]).toEqual({
      date: '2026-12-06',
      day: 6,
      weekdayShort: 'Sun',
      weekday: 0,
      isSunday: true,
    });
  });

  it('filters dates by selected weekdays for bulk marking', () => {
    const sundays = filterDatesByWeekdays('2026-12', [0]);
    expect(sundays).toEqual(['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27']);
    expect(filterDatesByWeekdays('2026-12', [])).toEqual([]);
  });

  it('computes leave balances with and without allocation rows', () => {
    expect(computeLeaveBalance(12, 3.5)).toEqual({
      allocated: 12,
      used: 3.5,
      remaining: 8.5,
      hasAllocationRow: true,
    });
    expect(computeLeaveBalance(null, 2)).toEqual({
      allocated: 0,
      used: 2,
      remaining: -2,
      hasAllocationRow: false,
    });
  });

  it('provides short labels for all attendance statuses', () => {
    expect(ATTENDANCE_STATUS_SHORT.present).toBe('P');
    expect(ATTENDANCE_STATUS_SHORT.half_day).toBe('HD');
    expect(ATTENDANCE_STATUS_SHORT.week_off).toBe('WO');
    expect(ATTENDANCE_STATUS_SHORT.holiday).toBe('H');
  });

  it('parses staff module URL filters with defaults from canteen list', () => {
    const params = new URLSearchParams({
      tab: 'attendance',
      attMonth: '2026-11',
      attCanteenId: 'c1',
      canteenId: 'c2',
      q: '  Ravi ',
      status: 'inactive',
      leaveYear: '2025',
      holidayYear: '2027',
    });
    const filters = parseStaffModuleFilters(params, '2026-12-21', [
      { id: 'c1', type: 'main', is_active: true },
      { id: 'c2', type: 'sub', is_active: true },
    ]);
    expect(filters).toEqual({
      tab: 'attendance',
      page: 1,
      pageSize: 12,
      q: 'Ravi',
      canteenId: 'c2',
      status: 'inactive',
      leaveYear: 2025,
      attCanteenId: 'c1',
      attMonth: '2026-11',
      holidayYear: 2027,
    });

    const fallback = parseStaffModuleFilters(new URLSearchParams(), '2026-12-21', [
      { id: 'c1', type: 'main', is_active: true },
      { id: 'c2', type: 'sub', is_active: true },
    ]);
    expect(fallback.attCanteenId).toBe('c2');
    expect(fallback.attMonth).toBe('2026-12');
    expect(fallback.leaveYear).toBe(2026);
    expect(fallback.holidayYear).toBe(2026);
    expect(fallback.status).toBe('all');
    expect(fallback.canteenId).toBe('all');
  });
});
