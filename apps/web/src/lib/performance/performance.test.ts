import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';

import {
  buildMonthWindow,
  buildStaffTrendSeries,
  computeAbsencePatterns,
  computeCanteenAnalytics,
  computeStaffRankings,
  extractPerformanceThresholds,
} from './analytics';
import {
  buildCanteenPerformancePdfBuffer,
  buildCanteenPerformanceXlsxBuffer,
  buildStaffPerformancePdfBuffer,
  buildStaffPerformanceXlsxBuffer,
} from './export';
import { parsePerformanceFilters, type PerformanceModulePayload } from './server';

describe('performance analytics engine and exporters', () => {
  it('builds 6-month and 12-month windows across year boundaries', () => {
    expect(buildMonthWindow('2026-03-01', 6)).toEqual([
      '2025-10-01',
      '2025-11-01',
      '2025-12-01',
      '2026-01-01',
      '2026-02-01',
      '2026-03-01',
    ]);
    expect(buildMonthWindow('2026-12-01', 12)).toHaveLength(12);
    expect(buildMonthWindow('2026-12-01', 12)[0]).toBe('2026-01-01');
  });

  it('extracts thresholds strictly from alert_rules and settings', () => {
    const thresholds = extractPerformanceThresholds(
      [
        { key: 'late_count_month', enabled: true, notify_email: false, config: { max_late: 4 } },
        { key: 'absent_streak', enabled: true, notify_email: true, config: { min_streak: 2 } },
        {
          key: 'overtime_spike',
          enabled: false,
          notify_email: false,
          config: { max_overtime_minutes: 1200 },
        },
        { key: 'advance_ratio', enabled: true, notify_email: false, config: { max_ratio: 0.4 } },
      ],
      15,
    );

    expect(thresholds.late_grace_minutes).toBe(15);
    expect(thresholds.late_count_month).toEqual({
      enabled: true,
      notify_email: false,
      threshold: 4,
    });
    expect(thresholds.overtime_spike.enabled).toBe(false);
    expect(thresholds.advance_ratio.threshold).toBe(0.4);
  });

  it('computes rankings, most improved delta, streaks, weekday heatmap, and canteen ratios', async () => {
    const canteens = [
      { id: 'c1', name: 'Block A Sub Canteen', type: 'sub', is_active: true },
      { id: 'c2', name: 'Hostel Sub Canteen', type: 'sub', is_active: true },
    ];
    const staff = [
      {
        id: 's1',
        employee_code: 'EMP-101',
        name: 'Ramesh Sharma',
        designation: 'Supervisor',
        canteen_id: 'c1',
        is_active: true,
      },
      {
        id: 's2',
        employee_code: 'EMP-102',
        name: 'Suresh Yadav',
        designation: 'Cashier',
        canteen_id: 'c2',
        is_active: true,
      },
    ];

    const thresholds = extractPerformanceThresholds(
      [
        { key: 'late_count_month', enabled: true, notify_email: false, config: { max_late: 3 } },
        { key: 'absent_streak', enabled: true, notify_email: true, config: { min_streak: 2 } },
        {
          key: 'overtime_spike',
          enabled: true,
          notify_email: false,
          config: { max_overtime_minutes: 600 },
        },
        { key: 'advance_ratio', enabled: true, notify_email: false, config: { max_ratio: 0.5 } },
      ],
      10,
    );

    const attendance = [
      { staff_id: 's2', canteen_id: 'c2', business_date: '2026-12-07', status: 'absent' }, // Mon
      { staff_id: 's2', canteen_id: 'c2', business_date: '2026-12-08', status: 'absent' }, // Tue -> 2d streak!
      { staff_id: 's2', canteen_id: 'c2', business_date: '2026-12-09', status: 'present' },
    ];

    const patterns = computeAbsencePatterns({
      attendanceRows: attendance,
      staff,
      canteens,
      absentStreakThreshold: thresholds.absent_streak,
    });
    expect(patterns.weekdaySummary[0]?.absent_count).toBe(1); // Mon
    expect(patterns.weekdaySummary[1]?.absent_count).toBe(1); // Tue
    expect(patterns.streaks[0]).toMatchObject({
      staff_id: 's2',
      max_streak: 2,
      breaches_threshold: true,
    });

    const statsRows = [
      {
        staff_id: 's1',
        month: '2026-11-01',
        present_days: 20,
        half_days: 0,
        absent_days: 2,
        leave_days: 0,
        late_count: 1,
        late_minutes: 10,
        overtime_minutes: 60,
        attendance_pct: 90.9,
        punctuality_pct: 95.0,
      },
      {
        staff_id: 's1',
        month: '2026-12-01',
        present_days: 25,
        half_days: 0,
        absent_days: 0,
        leave_days: 0,
        late_count: 0,
        late_minutes: 0,
        overtime_minutes: 120,
        attendance_pct: 100.0,
        punctuality_pct: 100.0,
      },
      {
        staff_id: 's2',
        month: '2026-11-01',
        present_days: 22,
        half_days: 0,
        absent_days: 1,
        leave_days: 0,
        late_count: 0,
        late_minutes: 0,
        overtime_minutes: 0,
        attendance_pct: 95.7,
        punctuality_pct: 100.0,
      },
      {
        staff_id: 's2',
        month: '2026-12-01',
        present_days: 18,
        half_days: 0,
        absent_days: 4,
        leave_days: 0,
        late_count: 3,
        late_minutes: 45,
        overtime_minutes: 0,
        attendance_pct: 81.8,
        punctuality_pct: 83.3,
      },
    ];

    const rankings = computeStaffRankings({
      staff,
      canteens,
      statsRows,
      selectedMonth: '2026-12-01',
      outstandingByStaff: new Map([['s2', 9000]]),
      baseSalaryByStaff: new Map([['s2', 15000]]),
      thresholds,
      streakByStaff: patterns.streakMap,
    });

    expect(rankings.topPerformers[0]?.staff_id).toBe('s1');
    expect(rankings.mostImproved[0]?.staff_id).toBe('s1');
    expect(rankings.mostImproved[0]?.attendance_delta).toBe(9.1);
    expect(rankings.bottomPerformers[0]?.breached_rules).toHaveLength(3); // late_count, absent_streak, advance_ratio

    const monthWindow = buildMonthWindow('2026-12-01', 6);
    const trend = buildStaffTrendSeries('s1', monthWindow, statsRows);
    expect(trend).toHaveLength(6);
    expect(trend[5]?.overtime_hours).toBe(2);

    const canteenAnalytics = computeCanteenAnalytics({
      canteens,
      staff,
      statsRows,
      productivityRows: [
        {
          canteen_id: 'c1',
          business_date: '2026-12-10',
          total_amount: 10000,
          staff_present: 5,
          sales_per_staff: 2000,
        },
      ],
      payslipCosts: [
        {
          canteen_id: 'c1',
          month: '2026-12-01',
          gross_pay: 2000,
          pf_employer: 240,
          esi_employer: 60,
        },
      ],
      monthWindow,
      selectedMonth: '2026-12-01',
      scopeCanteenId: 'all',
    });

    const c1Comp = canteenAnalytics.comparison.find((c) => c.canteen_id === 'c1');
    expect(c1Comp?.payroll_cost).toBe(2300);
    expect(c1Comp?.sales_total).toBe(10000);
    expect(c1Comp?.cost_vs_sales_pct).toBe(23);
    expect(c1Comp?.avg_sales_per_staffed_day).toBe(2000);

    const filters = parsePerformanceFilters(
      new URLSearchParams({ tab: 'rankings', months: '12', canteenId: 'c1' }),
      '2026-12-21',
      canteens,
      staff,
    );
    expect(filters.months).toBe(12);
    expect(filters.canteenId).toBe('c1');
    expect(filters.staffId).toBe('s1');

    // Verify PDF & XLSX per-staff and per-canteen export generators
    const payload: PerformanceModulePayload = {
      serverBusinessDate: '2026-12-21',
      timezone: 'Asia/Kolkata',
      filters,
      thresholds,
      alertRules: [],
      canteens,
      designations: ['Cashier', 'Supervisor'],
      staffOptions: staff.map((s) => ({
        ...s,
        canteen_name: canteens.find((c) => c.id === s.canteen_id)?.name ?? 'Canteen',
      })),
      selectedStaffProfile: rankings.topPerformers[0] ?? null,
      selectedStaffTrend: trend,
      rankings,
      canteenComparison: canteenAnalytics.comparison,
      monthlyTrends: canteenAnalytics.monthlyTrends,
      dailyProductivitySeries: canteenAnalytics.dailyProductivitySeries,
      absencePatterns: {
        weekdaySummary: patterns.weekdaySummary,
        staffWeekdayMatrix: patterns.staffWeekdayMatrix,
        streaks: patterns.streaks,
      },
      alerts: [],
      alertCounts: { active: 0, snoozed: 0, resolved: 0, total: 0 },
    };

    const staffPdf = await buildStaffPerformancePdfBuffer(payload);
    expect(staffPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const canteenPdf = await buildCanteenPerformancePdfBuffer(payload);
    expect(canteenPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    const staffXlsx = await buildStaffPerformanceXlsxBuffer(payload);
    const staffWb = new ExcelJS.Workbook();
    await staffWb.xlsx.load(staffXlsx as unknown as ArrayBuffer);
    expect(staffWb.worksheets.map((w) => w.name)).toEqual([
      'Staff Scorecard',
      'Monthly Trend',
      'Staff Alerts & Streaks',
    ]);

    const canteenXlsx = await buildCanteenPerformanceXlsxBuffer(payload);
    const canteenWb = new ExcelJS.Workbook();
    await canteenWb.xlsx.load(canteenXlsx as unknown as ArrayBuffer);
    expect(canteenWb.worksheets.map((w) => w.name)).toEqual([
      'Canteen Comparison',
      'Cost & Sales Trends',
      'Staff Rankings',
      'Day Productivity',
      'Absence Heatmap',
    ]);
  });
});
