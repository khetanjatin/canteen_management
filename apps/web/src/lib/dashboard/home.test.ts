import { describe, expect, it } from 'vitest';

import { buildHomeDashboardMetrics } from './home';

describe('home dashboard operational metrics builder', () => {
  it('computes lock status, today vs yesterday sales, unverified counts, low stock, attendance completion, payroll & active alerts', () => {
    const payload = buildHomeDashboardMetrics({
      todayBusinessDate: '2026-12-21',
      yesterdayBusinessDate: '2026-12-20',
      timezone: 'Asia/Kolkata',
      cutoff: 2,
      lowStockThreshold: 20,
      criticalStockThreshold: 5,
      nowIso: '2026-12-21T05:00:00.000Z',
      canteens: [
        {
          id: 'c1',
          name: 'Main Central',
          type: 'main',
          location: 'Central',
          track_stock: false,
          is_active: true,
          is_locked: false,
          locked_at: null,
          lock_reason: null,
        },
        {
          id: 'c2',
          name: 'Block A Sub',
          type: 'sub',
          location: 'Block A',
          track_stock: true,
          is_active: true,
          is_locked: true,
          locked_at: '2026-12-21T04:00:00Z',
          lock_reason: 'Sales verified',
        },
      ],
      recentSales: [
        {
          id: 'sale-today',
          canteen_id: 'c2',
          business_date: '2026-12-21',
          total_amount: 1500,
          verified_by: null,
        },
        {
          id: 'sale-yest',
          canteen_id: 'c2',
          business_date: '2026-12-20',
          total_amount: 1000,
          verified_by: 'u1',
        },
      ],
      unverifiedSales: [
        { id: 'sale-today', canteen_id: 'c2', business_date: '2026-12-21' },
        { id: 'sale-old', canteen_id: 'c2', business_date: '2026-12-18' },
      ],
      stockRows: [
        { canteen_id: 'c1', item_id: 'i1', quantity: 0 }, // ignored because c1 untracked
        { canteen_id: 'c2', item_id: 'i1', quantity: 3 }, // critical (<= 5)
        { canteen_id: 'c2', item_id: 'i2', quantity: 14 }, // low (<= 20)
        { canteen_id: 'c2', item_id: 'i3', quantity: 50 }, // healthy
      ],
      items: [
        { id: 'i1', name: 'Mineral Water', unit_id: 'u-btl', is_active: true },
        { id: 'i2', name: 'Samosa', unit_id: 'u-pcs', is_active: true },
        { id: 'i3', name: 'Tea', unit_id: 'u-pcs', is_active: true },
      ],
      units: [
        { id: 'u-btl', abbreviation: 'btl' },
        { id: 'u-pcs', abbreviation: 'pcs' },
      ],
      staff: [
        {
          id: 's1',
          employee_code: 'EMP-101',
          name: 'Ramesh',
          canteen_id: 'c2',
          is_active: true,
          joined_on: '2025-01-01',
          left_on: null,
        },
        {
          id: 's2',
          employee_code: 'EMP-102',
          name: 'Suresh',
          canteen_id: 'c2',
          is_active: true,
          joined_on: '2025-01-01',
          left_on: null,
        },
      ],
      todayAttendance: [{ staff_id: 's1', canteen_id: 'c2', status: 'present' }],
      pendingRuns: [{ id: 'run-1', month: '2026-12-01', canteen_id: null, status: 'finalized' }],
      pendingPayslips: [
        { id: 'ps-1', run_id: 'run-1', net_pay: 15000, paid_on: null },
        { id: 'ps-2', run_id: 'run-1', net_pay: 12000, paid_on: '2026-12-21' },
      ],
      unresolvedAlerts: [
        {
          id: 'a-active',
          rule_key: 'absent_streak',
          severity: 'critical',
          message: 'Active alert',
          staff_id: 's1',
          canteen_id: 'c2',
          snoozed_until: null,
          created_at: '2026-12-21T03:00:00Z',
        },
        {
          id: 'a-snoozed',
          rule_key: 'late_count_month',
          severity: 'warning',
          message: 'Snoozed alert',
          staff_id: 's2',
          canteen_id: 'c2',
          snoozed_until: '2026-12-22T05:00:00.000Z',
          created_at: '2026-12-21T03:00:00Z',
        },
      ],
    });

    expect(payload.summary).toEqual({
      totalCanteens: 2,
      lockedCanteensCount: 1,
      openCanteensCount: 1,
      todaySalesTotal: 1500,
      yesterdaySalesTotal: 1000,
      salesDeltaAmount: 500,
      salesDeltaPct: 50,
      totalUnverifiedSalesCount: 2,
      lowStockCount: 1,
      criticalStockCount: 1,
      todayAttendanceMarked: 1,
      todayAttendanceExpected: 2,
      todayAttendancePct: 50,
      pendingPayrollRunsCount: 1,
      unpaidPayslipsCount: 1,
      unpaidPayrollTotal: 15000,
      activeAlertsCount: 1,
    });

    const c2 = payload.canteens.find((c) => c.id === 'c2');
    expect(c2?.is_locked).toBe(true);
    expect(c2?.unverified_sales_count).toBe(2);
    expect(c2?.attendance_completion_pct).toBe(50);

    expect(payload.lowStockItems).toHaveLength(2);
    expect(payload.lowStockItems[0]).toMatchObject({
      item_name: 'Mineral Water',
      severity: 'critical',
    });
    expect(payload.activeAlerts).toHaveLength(1);
    expect(payload.activeAlerts[0]?.id).toBe('a-active');
  });
});
