import { describe, expect, it } from 'vitest';
import {
  calculateAdvanceRecoveries,
  calculatePayslip,
  calculateStatutoryContribution,
  getMonthCalendarDays,
  selectStatutoryRule,
  type PayrollStatutoryRuleInput,
} from './payroll.js';

const RULES: PayrollStatutoryRuleInput[] = [
  {
    code: 'PF',
    employee_rate: 12,
    employer_rate: 12,
    wage_ceiling: 15000,
    effective_from: '2026-01-01',
  },
  {
    code: 'ESI',
    employee_rate: 0.75,
    employer_rate: 3.25,
    wage_ceiling: 21000,
    effective_from: '2026-01-01',
  },
  {
    code: 'PF',
    employee_rate: 10,
    employer_rate: 10,
    wage_ceiling: 18000,
    effective_from: '2027-01-01',
  },
];

describe('payroll calculation module', () => {
  it('1. calculates full-month salary with calendar denominator (31 days)', () => {
    const res = calculatePayslip({
      month: '2026-12-01',
      structure: {
        base_salary: 15500,
        overtime_rate_hour: 100,
        pf_applicable: false,
        esi_applicable: false,
        day_basis: 'calendar',
      },
      attendance: {
        present: 26,
        half_days: 0,
        paid_leave: 1,
        week_off: 4,
        holiday: 0,
        absent: 0,
        unpaid_leave: 0,
      },
    });

    expect(res.month_days).toBe(31);
    expect(res.denominator_days).toBe(31);
    expect(res.payable_days).toBe(31);
    expect(res.unpaid_days).toBe(0);
    expect(res.base_pay).toBe(15500);
    expect(res.net_pay).toBe(15500);
  });

  it('2. uses fixed_days denominator when day_basis is fixed', () => {
    const res = calculatePayslip({
      month: '2026-12-01',
      structure: {
        base_salary: 13000,
        overtime_rate_hour: 0,
        pf_applicable: false,
        esi_applicable: false,
        day_basis: 'fixed',
        fixed_days: 26,
      },
      attendance: {
        present: 24,
        half_days: 0,
        paid_leave: 0,
        week_off: 0,
        holiday: 0,
        absent: 2,
        unpaid_leave: 0,
      },
    });

    expect(res.month_days).toBe(31);
    expect(res.denominator_days).toBe(26);
    expect(res.payable_days).toBe(24);
    expect(res.unpaid_days).toBe(2);
    expect(res.base_pay).toBe(12000);
  });

  it('3. handles leap-year vs non-leap-year February calendar days', () => {
    expect(getMonthCalendarDays('2024-02-01')).toBe(29);
    expect(getMonthCalendarDays('2026-02-01')).toBe(28);

    const leapRes = calculatePayslip({
      month: '2024-02-01',
      structure: {
        base_salary: 14500,
        overtime_rate_hour: 0,
        pf_applicable: false,
        esi_applicable: false,
        day_basis: 'calendar',
      },
      attendance: {
        present: 25,
        half_days: 0,
        paid_leave: 0,
        week_off: 4,
        holiday: 0,
        absent: 0,
        unpaid_leave: 0,
      },
    });
    expect(leapRes.month_days).toBe(29);
    expect(leapRes.base_pay).toBe(14500);
  });

  it('4. prorates salary for mid-month joiner (joined on 16th of 31-day month)', () => {
    const res = calculatePayslip({
      month: '2026-12-01',
      structure: {
        base_salary: 15500,
        overtime_rate_hour: 0,
        pf_applicable: false,
        esi_applicable: false,
        day_basis: 'calendar',
      },
      attendance: {
        present: 14,
        half_days: 0,
        paid_leave: 0,
        week_off: 2,
        holiday: 0,
        absent: 0,
        unpaid_leave: 0,
      },
    });

    expect(res.payable_days).toBe(16);
    expect(res.base_pay).toBe(8000);
  });

  it('5. prorates salary for mid-month leaver (left on 15th of 30-day month)', () => {
    const res = calculatePayslip({
      month: '2026-11-01',
      structure: {
        base_salary: 15000,
        overtime_rate_hour: 0,
        pf_applicable: false,
        esi_applicable: false,
        day_basis: 'calendar',
      },
      attendance: {
        present: 12,
        half_days: 0,
        paid_leave: 1,
        week_off: 2,
        holiday: 0,
        absent: 0,
        unpaid_leave: 0,
      },
    });

    expect(res.month_days).toBe(30);
    expect(res.payable_days).toBe(15);
    expect(res.base_pay).toBe(7500);
  });

  it('6. handles staff who both joined and left mid-month', () => {
    const res = calculatePayslip({
      month: '2026-10-01',
      structure: {
        base_salary: 15500,
        overtime_rate_hour: 0,
        pf_applicable: false,
        esi_applicable: false,
        day_basis: 'calendar',
      },
      attendance: {
        present: 8,
        half_days: 2,
        paid_leave: 0,
        week_off: 1,
        holiday: 0,
        absent: 1,
        unpaid_leave: 0,
      },
    });

    expect(res.payable_days).toBe(10);
    expect(res.unpaid_days).toBe(1);
    expect(res.base_pay).toBe(5000);
  });

  it('7. counts half days as 0.5 payable days', () => {
    const res = calculatePayslip({
      month: '2026-11-01',
      structure: {
        base_salary: 30000,
        overtime_rate_hour: 0,
        pf_applicable: false,
        esi_applicable: false,
        day_basis: 'calendar',
      },
      attendance: {
        present: 20,
        half_days: 3,
        paid_leave: 0,
        week_off: 4,
        holiday: 0,
        absent: 3,
        unpaid_leave: 0,
      },
    });

    expect(res.present_days).toBe(21.5);
    expect(res.payable_days).toBe(25.5);
    expect(res.base_pay).toBe(25500);
  });

  it('8. includes paid_leave, week_off, and holiday in payable_days and excludes absent/unpaid_leave', () => {
    const res = calculatePayslip({
      month: '2026-11-01',
      structure: {
        base_salary: 15000,
        overtime_rate_hour: 0,
        pf_applicable: false,
        esi_applicable: false,
        day_basis: 'calendar',
      },
      attendance: {
        present: 18,
        half_days: 0,
        paid_leave: 2,
        week_off: 4,
        holiday: 2,
        absent: 2,
        unpaid_leave: 2,
      },
    });

    expect(res.payable_days).toBe(26);
    expect(res.paid_leave_days).toBe(2);
    expect(res.unpaid_days).toBe(4);
    expect(res.base_pay).toBe(13000);
  });

  it('9. computes overtime_pay from overtime_hours * overtime_rate_hour', () => {
    const res = calculatePayslip({
      month: '2026-11-01',
      structure: {
        base_salary: 15000,
        overtime_rate_hour: 125.5,
        pf_applicable: false,
        esi_applicable: false,
        day_basis: 'calendar',
      },
      attendance: {
        present: 26,
        half_days: 0,
        paid_leave: 0,
        week_off: 4,
        holiday: 0,
        absent: 0,
        unpaid_leave: 0,
      },
      overtime_hours: 8.5,
    });

    expect(res.overtime_pay).toBe(1066.75);
    expect(res.gross_pay).toBe(16066.75);
  });

  it('10. includes itemized bonus and deduction payslip lines', () => {
    const res = calculatePayslip({
      month: '2026-11-01',
      structure: {
        base_salary: 15000,
        overtime_rate_hour: 0,
        pf_applicable: false,
        esi_applicable: false,
        day_basis: 'calendar',
      },
      attendance: {
        present: 26,
        half_days: 0,
        paid_leave: 0,
        week_off: 4,
        holiday: 0,
        absent: 0,
        unpaid_leave: 0,
      },
      lines: [
        { kind: 'earning', label: 'Festival Bonus', amount: 1500 },
        { kind: 'earning', label: 'Uniform Allowance', amount: 300 },
        { kind: 'deduction', label: 'Uniform Damage', amount: 250 },
      ],
    });

    expect(res.bonus).toBe(1800);
    expect(res.other_deductions).toBe(250);
    expect(res.gross_pay).toBe(16800);
    expect(res.total_deductions).toBe(250);
    expect(res.net_pay).toBe(16550);
  });

  it('11. calculates PF and ESI below wage ceilings without capping', () => {
    const res = calculatePayslip({
      month: '2026-12-01',
      structure: {
        base_salary: 12400,
        overtime_rate_hour: 100,
        pf_applicable: true,
        esi_applicable: true,
        day_basis: 'calendar',
      },
      attendance: {
        present: 27,
        half_days: 0,
        paid_leave: 0,
        week_off: 4,
        holiday: 0,
        absent: 0,
        unpaid_leave: 0,
      },
      overtime_hours: 10,
      statutory_rules: RULES,
    });

    // base_pay = 12400 (< 15000 PF ceiling), gross_pay = 13400 (< 21000 ESI ceiling)
    expect(res.base_pay).toBe(12400);
    expect(res.gross_pay).toBe(13400);
    expect(res.pf_employee).toBe(1488);
    expect(res.pf_employer).toBe(1488);
    expect(res.esi_employee).toBe(100.5);
    expect(res.esi_employer).toBe(435.5);
  });

  it('12. caps PF and ESI at statutory wage ceilings when wages exceed ceiling', () => {
    const res = calculatePayslip({
      month: '2026-12-01',
      structure: {
        base_salary: 25000,
        overtime_rate_hour: 0,
        pf_applicable: true,
        esi_applicable: true,
        day_basis: 'calendar',
      },
      attendance: {
        present: 27,
        half_days: 0,
        paid_leave: 0,
        week_off: 4,
        holiday: 0,
        absent: 0,
        unpaid_leave: 0,
      },
      statutory_rules: RULES,
    });

    // PF capped at 15000 -> 12% = 1800; ESI capped at 21000 -> 0.75% = 157.5, 3.25% = 682.5
    expect(res.pf_employee).toBe(1800);
    expect(res.pf_employer).toBe(1800);
    expect(res.esi_employee).toBe(157.5);
    expect(res.esi_employer).toBe(682.5);
    expect(res.total_deductions).toBe(1957.5);
    expect(res.net_pay).toBe(23042.5);
  });

  it('13. handles uncapped statutory rule (wage_ceiling = null) and selects rule effective for month', () => {
    const uncapped = calculateStatutoryContribution(25000, {
      employee_rate: 2,
      employer_rate: 3,
      wage_ceiling: null,
    });
    expect(uncapped).toEqual({ employee: 500, employer: 750, cappedWage: 25000 });

    expect(selectStatutoryRule(RULES, 'PF', '2026-12-01')?.effective_from).toBe('2026-01-01');
    expect(selectStatutoryRule(RULES, 'PF', '2027-02-01')?.effective_from).toBe('2027-01-01');
    expect(selectStatutoryRule(RULES, 'PF', '2025-12-01')).toBeNull();
  });

  it('14. recovers advances capped by recovery_per_month when outstanding is higher', () => {
    const adv = calculateAdvanceRecoveries([
      { advance_id: 'a1', recovery_per_month: 1000, outstanding: 3500 },
    ]);
    expect(adv).toEqual({
      totalRecovery: 1000,
      recoveries: [{ advance_id: 'a1', amount: 1000 }],
    });
  });

  it('15. recovers only remaining outstanding when less than recovery_per_month across advances', () => {
    const res = calculatePayslip({
      month: '2026-11-01',
      structure: {
        base_salary: 15000,
        overtime_rate_hour: 0,
        pf_applicable: false,
        esi_applicable: false,
        day_basis: 'calendar',
      },
      attendance: {
        present: 26,
        half_days: 0,
        paid_leave: 0,
        week_off: 4,
        holiday: 0,
        absent: 0,
        unpaid_leave: 0,
      },
      advances: [
        { advance_id: 'a1', recovery_per_month: 1000, outstanding: 450 },
        { advance_id: 'a2', recovery_per_month: 750, outstanding: 2000 },
        { advance_id: 'a3', recovery_per_month: 500, outstanding: 0 },
      ],
    });

    expect(res.advance_recovery).toBe(1200);
    expect(res.advance_recoveries).toEqual([
      { advance_id: 'a1', amount: 450 },
      { advance_id: 'a2', amount: 750 },
    ]);
    expect(res.net_pay).toBe(13800);
  });

  it('16. handles zero attendance cleanly with zero pay and zero statutory deductions', () => {
    const res = calculatePayslip({
      month: '2026-12-01',
      structure: {
        base_salary: 18000,
        overtime_rate_hour: 100,
        pf_applicable: true,
        esi_applicable: true,
        day_basis: 'calendar',
      },
      attendance: {
        present: 0,
        half_days: 0,
        paid_leave: 0,
        week_off: 0,
        holiday: 0,
        absent: 31,
        unpaid_leave: 0,
      },
      statutory_rules: RULES,
    });

    expect(res.payable_days).toBe(0);
    expect(res.unpaid_days).toBe(31);
    expect(res.base_pay).toBe(0);
    expect(res.gross_pay).toBe(0);
    expect(res.pf_employee).toBe(0);
    expect(res.esi_employee).toBe(0);
    expect(res.net_pay).toBe(0);
  });

  it('17. validates month format and fixed_days requirement', () => {
    expect(() => getMonthCalendarDays('2026-12-15')).toThrow(RangeError);
    expect(() =>
      calculatePayslip({
        month: '2026-12-01',
        structure: {
          base_salary: 10000,
          overtime_rate_hour: 0,
          pf_applicable: false,
          esi_applicable: false,
          day_basis: 'fixed',
          fixed_days: 0,
        },
        attendance: {
          present: 10,
          half_days: 0,
          paid_leave: 0,
          week_off: 0,
          holiday: 0,
          absent: 0,
          unpaid_leave: 0,
        },
      }),
    ).toThrow(RangeError);
  });
});
