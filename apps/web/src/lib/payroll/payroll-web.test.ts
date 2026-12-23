import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';

import { buildPayrollMonthSummaryXlsxBuffer, buildPayslipPdfBuffer } from './export';
import {
  formatInr,
  formatMonthLabel,
  formatPdfInr,
  normalizeMonthFirstDay,
  parsePayrollTab,
  sanitizeFilenameSlug,
} from './helpers';
import { parsePayrollFilters, type PayrollRunDetails, type PayslipDetailPayload } from './server';

function makeSampleRunDetails(): PayrollRunDetails {
  return {
    run: {
      id: 'run-1',
      month: '2026-12-01',
      canteen_id: null,
      canteen_name: 'All Canteens',
      status: 'finalized',
      created_by: 'user-1',
      finalized_at: '2026-12-21T05:00:00Z',
    },
    attendance_mode: 'warn',
    warnings: [
      {
        staff_id: 's1',
        employee_code: 'EMP-101',
        name: 'Ramesh Sharma',
        canteen_name: 'Block A Sub Canteen',
        expected_days: 31,
        marked_days: 30,
        missing_days: 1,
      },
    ],
    summary: {
      payslip_count: 1,
      paid_count: 0,
      unpaid_count: 1,
      warnings_count: 1,
      total_base_pay: 17903.23,
      total_overtime_pay: 240,
      total_bonus: 500,
      total_gross_pay: 18643.23,
      total_pf_employee: 1800,
      total_esi_employee: 139.82,
      total_pf_employer: 1800,
      total_esi_employer: 605.9,
      total_advance_recovery: 1000,
      total_other_deductions: 100,
      total_deductions: 3039.82,
      total_net_pay: 15603.41,
    },
    canteen_totals: [
      {
        canteen_id: 'c2',
        canteen_name: 'Block A Sub Canteen',
        staff_count: 1,
        total_gross_pay: 18643.23,
        total_deductions: 3039.82,
        total_net_pay: 15603.41,
        total_pf_employer: 1800,
        total_esi_employer: 605.9,
        total_employer_statutory: 2405.9,
      },
    ],
    payslips: [
      {
        id: 'ps-1',
        run_id: 'run-1',
        staff_id: 's1',
        canteen_id: 'c2',
        employee_code: 'EMP-101',
        staff_name: 'Ramesh Sharma',
        designation: 'Supervisor',
        canteen_name: 'Block A Sub Canteen',
        month_days: 31,
        present_days: 30,
        paid_leave_days: 0,
        unpaid_days: 1,
        overtime_hours: 2,
        base_pay: 17903.23,
        overtime_pay: 240,
        bonus: 500,
        other_deductions: 100,
        advance_recovery: 1000,
        pf_employee: 1800,
        esi_employee: 139.82,
        pf_employer: 1800,
        esi_employer: 605.9,
        gross_pay: 18643.23,
        total_deductions: 3039.82,
        net_pay: 15603.41,
        paid_on: null,
        structure_snapshot: {
          salary_structure: {
            base_salary: 18500,
            day_basis: 'calendar',
            fixed_days: null,
          },
          frozen_at: '2026-12-21T05:00:00Z',
        },
        expected_days: 31,
        marked_days: 30,
        missing_days: 1,
        lines: [
          {
            id: 'l1',
            payslip_id: 'ps-1',
            kind: 'earning',
            label: 'Festival Bonus',
            amount: 500,
          },
          {
            id: 'l2',
            payslip_id: 'ps-1',
            kind: 'deduction',
            label: 'Uniform Damage',
            amount: 100,
          },
        ],
        advance_recoveries: [
          {
            advance_id: 'adv-1',
            given_on: '2026-12-02',
            original_amount: 3000,
            recovered_here: 1000,
            note: 'Personal emergency',
          },
        ],
      },
    ],
  };
}

describe('payroll web helpers, filters, XLSX and PDF exports', () => {
  it('parses tabs, month normalization, formatting, and filename slugs', () => {
    expect(parsePayrollTab('structures')).toBe('structures');
    expect(parsePayrollTab('advances')).toBe('advances');
    expect(parsePayrollTab('statutory')).toBe('statutory');
    expect(parsePayrollTab('invalid')).toBe('runs');

    expect(normalizeMonthFirstDay('2026-04', '2026-12-21')).toBe('2026-04-01');
    expect(normalizeMonthFirstDay('2026-05-01', '2026-12-21')).toBe('2026-05-01');
    expect(normalizeMonthFirstDay(undefined, '2026-12-21')).toBe('2026-12-01');

    expect(formatMonthLabel('2026-12-01')).toContain('December');
    expect(formatInr(1500.5)).toContain('1,500.50');
    expect(formatPdfInr(1500.5)).toBe('Rs. 1,500.50');
    expect(sanitizeFilenameSlug('Block A Sub Canteen')).toBe('block-a-sub-canteen');
  });

  it('resolves payroll filters and matching runId from URL params', () => {
    const canteens = [{ id: 'c1' }, { id: 'c2' }];
    const runs = [
      { id: 'r-dec-all', month: '2026-12-01', canteen_id: null },
      { id: 'r-dec-c2', month: '2026-12-01', canteen_id: 'c2' },
    ];

    const f1 = parsePayrollFilters(
      new URLSearchParams({ tab: 'runs', month: '2026-12', canteenId: 'c2' }),
      '2026-12-21',
      canteens,
      runs,
    );
    expect(f1).toEqual({
      tab: 'runs',
      month: '2026-12-01',
      canteenId: 'c2',
      runId: 'r-dec-c2',
      q: '',
    });

    const f2 = parsePayrollFilters(
      new URLSearchParams({ runId: 'r-dec-all', canteenId: 'unknown', q: ' ramesh ' }),
      '2026-12-21',
      canteens,
      runs,
    );
    expect(f2.canteenId).toBe('all');
    expect(f2.runId).toBe('r-dec-all');
    expect(f2.q).toBe('ramesh');
  });

  it('builds accountant XLSX summary workbook with SQL totals and itemized sheets', async () => {
    const details = makeSampleRunDetails();
    const buf = await buildPayrollMonthSummaryXlsxBuffer(details);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);

    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      'Month Summary',
      'Payslip Register',
      'Adjustments & Advances',
    ]);

    const regSheet = wb.getWorksheet('Payslip Register');
    expect(regSheet?.getRow(2).getCell(1).value).toBe('EMP-101');
    expect(regSheet?.getRow(2).getCell(19).value).toBe(15603.41);
    expect(regSheet?.getRow(3).getCell(1).value).toBe('TOTAL');
    expect(regSheet?.getRow(3).getCell(19).value).toBe(15603.41);

    const adjSheet = wb.getWorksheet('Adjustments & Advances');
    expect(adjSheet?.rowCount).toBe(4); // header + 2 lines + 1 recovery
  });

  it('renders a valid server-side PDF payslip buffer', async () => {
    const details = makeSampleRunDetails();
    const firstPayslip = details.payslips[0];
    expect(firstPayslip).toBeDefined();

    const detailPayload: PayslipDetailPayload = {
      payslip: firstPayslip!,
      run: {
        id: details.run.id,
        month: details.run.month,
        canteen_id: details.run.canteen_id,
        status: details.run.status,
        created_by: details.run.created_by,
        finalized_at: details.run.finalized_at,
      },
      staff: {
        id: 's1',
        employee_code: 'EMP-101',
        name: 'Ramesh Sharma',
        phone: '+91-9811000101',
        designation: 'Supervisor',
        canteen_id: 'c2',
        shift_id: 'sh1',
        user_id: null,
        joined_on: '2025-04-01',
        left_on: null,
        is_active: true,
        created_at: '2025-04-01T00:00:00Z',
      },
      canteen: {
        id: 'c2',
        legacy_id: null,
        name: 'Block A Sub Canteen',
        type: 'sub',
        location: 'Academic Block A',
        contact_number: '+91-9000000002',
        track_stock: true,
        is_locked: false,
        locked_at: null,
        locked_by: null,
        lock_reason: null,
        is_active: true,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
      },
      lines: firstPayslip!.lines,
      advance_recoveries: firstPayslip!.advance_recoveries,
      attendance_breakdown: {
        present: 26,
        half_day: 0,
        paid_leave: 0,
        unpaid_leave: 0,
        week_off: 4,
        holiday: 0,
        absent: 1,
        overtime_minutes: 120,
      },
    };

    const pdfBuf = await buildPayslipPdfBuffer(detailPayload);
    expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdfBuf.length).toBeGreaterThan(1000);
  });
});
