import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { formatMonthLabel, formatPdfInr } from './helpers';
import type { PayrollRunDetails, PayslipDetailPayload } from './server';

/**
 * Generates an accountant-ready multi-sheet XLSX workbook directly from SQL-computed
 * `get_payroll_run_details` output (zero arithmetic performed in JS/UI).
 */
export async function buildPayrollMonthSummaryXlsxBuffer(
  details: PayrollRunDetails,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GLA Canteen v2';
  wb.created = new Date();

  const monthLabel = formatMonthLabel(details.run.month);
  const currencyNumFmt = '₹#,##0.00';

  // Sheet 1: Executive & Canteen Summary
  const summarySheet = wb.addWorksheet('Month Summary');
  summarySheet.columns = [
    { width: 28 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 22 },
  ];

  summarySheet.addRow(['GLA Canteen Payroll — Accountant Month Summary']).font = {
    bold: true,
    size: 14,
  };
  summarySheet.addRow(['Pay Period', monthLabel, 'Scope', details.run.canteen_name]);
  summarySheet.addRow([
    'Run Status',
    details.run.status.toUpperCase(),
    'Finalized At',
    details.run.finalized_at ?? 'Not finalized',
  ]);
  summarySheet.addRow([
    'Attendance Mode',
    details.attendance_mode.toUpperCase(),
    'Attendance Warnings',
    details.summary.warnings_count,
  ]);
  summarySheet.addRow([]);

  const totalsHeader = summarySheet.addRow(['Run Totals (SQL Computed)', 'Amount (INR)']);
  totalsHeader.font = { bold: true };
  const kpis: [string, number][] = [
    ['Employees in Run', details.summary.payslip_count],
    ['Paid Payslips', details.summary.paid_count],
    ['Unpaid Payslips', details.summary.unpaid_count],
    ['Total Base Pay', Number(details.summary.total_base_pay)],
    ['Total Overtime Pay', Number(details.summary.total_overtime_pay)],
    ['Total Bonus / Custom Earnings', Number(details.summary.total_bonus)],
    ['Total Gross Pay', Number(details.summary.total_gross_pay)],
    ['PF (Employee Share)', Number(details.summary.total_pf_employee)],
    ['ESI (Employee Share)', Number(details.summary.total_esi_employee)],
    ['Advance Recovery', Number(details.summary.total_advance_recovery)],
    ['Other Custom Deductions', Number(details.summary.total_other_deductions)],
    ['Total Deductions', Number(details.summary.total_deductions)],
    ['Total Net Payable', Number(details.summary.total_net_pay)],
    ['PF (Employer Share)', Number(details.summary.total_pf_employer)],
    ['ESI (Employer Share)', Number(details.summary.total_esi_employer)],
  ];
  for (const [idx, [label, val]] of kpis.entries()) {
    const row = summarySheet.addRow([label, val]);
    if (idx >= 3) {
      row.getCell(2).numFmt = currencyNumFmt;
    }
    if (label === 'Total Gross Pay' || label === 'Total Net Payable') {
      row.font = { bold: true };
    }
  }

  summarySheet.addRow([]);
  const canteenHeader = summarySheet.addRow([
    'Canteen',
    'Staff Count',
    'Gross Pay',
    'Deductions',
    'Net Payable',
    'PF Employer',
    'ESI Employer',
  ]);
  canteenHeader.font = { bold: true };
  for (const c of details.canteen_totals) {
    const row = summarySheet.addRow([
      c.canteen_name,
      c.staff_count,
      Number(c.total_gross_pay),
      Number(c.total_deductions),
      Number(c.total_net_pay),
      Number(c.total_pf_employer),
      Number(c.total_esi_employer),
    ]);
    for (const col of [3, 4, 5, 6, 7]) {
      row.getCell(col).numFmt = currencyNumFmt;
    }
  }

  // Sheet 2: Employee Payslip Register
  const regSheet = wb.addWorksheet('Payslip Register');
  regSheet.columns = [
    { width: 14 },
    { width: 22 },
    { width: 18 },
    { width: 22 },
    { width: 11 },
    { width: 11 },
    { width: 11 },
    { width: 11 },
    { width: 11 },
    { width: 14 },
    { width: 14 },
    { width: 13 },
    { width: 15 },
    { width: 13 },
    { width: 13 },
    { width: 14 },
    { width: 14 },
    { width: 15 },
    { width: 15 },
    { width: 13 },
    { width: 13 },
    { width: 13 },
    { width: 14 },
  ];

  const regHeader = regSheet.addRow([
    'Emp Code',
    'Employee Name',
    'Designation',
    'Canteen',
    'Month Days',
    'Present',
    'Paid Leave',
    'Unpaid',
    'OT Hours',
    'Base Pay',
    'Overtime Pay',
    'Bonus',
    'Gross Pay',
    'PF Emp',
    'ESI Emp',
    'Advance Rec.',
    'Other Ded.',
    'Total Ded.',
    'Net Pay',
    'PF Employer',
    'ESI Employer',
    'Paid On',
    'Attendance Warn',
  ]);
  regHeader.font = { bold: true };
  regSheet.views = [{ state: 'frozen', ySplit: 1 }];

  for (const p of details.payslips) {
    const row = regSheet.addRow([
      p.employee_code,
      p.staff_name,
      p.designation ?? '',
      p.canteen_name,
      Number(p.month_days),
      Number(p.present_days),
      Number(p.paid_leave_days),
      Number(p.unpaid_days),
      Number(p.overtime_hours),
      Number(p.base_pay),
      Number(p.overtime_pay),
      Number(p.bonus),
      Number(p.gross_pay),
      Number(p.pf_employee),
      Number(p.esi_employee),
      Number(p.advance_recovery),
      Number(p.other_deductions),
      Number(p.total_deductions),
      Number(p.net_pay),
      Number(p.pf_employer),
      Number(p.esi_employer),
      p.paid_on ?? 'Unpaid',
      p.missing_days > 0 ? `${p.missing_days} unmarked` : 'OK',
    ]);
    for (let c = 10; c <= 21; c++) {
      row.getCell(c).numFmt = currencyNumFmt;
    }
  }

  const grandRow = regSheet.addRow([
    'TOTAL',
    `${details.summary.payslip_count} Staff`,
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    Number(details.summary.total_base_pay),
    Number(details.summary.total_overtime_pay),
    Number(details.summary.total_bonus),
    Number(details.summary.total_gross_pay),
    Number(details.summary.total_pf_employee),
    Number(details.summary.total_esi_employee),
    Number(details.summary.total_advance_recovery),
    Number(details.summary.total_other_deductions),
    Number(details.summary.total_deductions),
    Number(details.summary.total_net_pay),
    Number(details.summary.total_pf_employer),
    Number(details.summary.total_esi_employer),
    `${details.summary.paid_count}/${details.summary.payslip_count} paid`,
    `${details.summary.warnings_count} warnings`,
  ]);
  grandRow.font = { bold: true };
  for (let c = 10; c <= 21; c++) {
    grandRow.getCell(c).numFmt = currencyNumFmt;
  }

  // Sheet 3: Custom Bonus/Deduction Lines & Advance Recoveries
  const itemSheet = wb.addWorksheet('Adjustments & Advances');
  itemSheet.columns = [
    { width: 14 },
    { width: 22 },
    { width: 18 },
    { width: 14 },
    { width: 28 },
    { width: 16 },
  ];
  const itemHeader = itemSheet.addRow([
    'Emp Code',
    'Employee Name',
    'Category',
    'Kind / Source',
    'Label / Note',
    'Amount',
  ]);
  itemHeader.font = { bold: true };

  for (const p of details.payslips) {
    for (const line of p.lines) {
      const r = itemSheet.addRow([
        p.employee_code,
        p.staff_name,
        'Payslip Line',
        line.kind.toUpperCase(),
        line.label,
        Number(line.amount),
      ]);
      r.getCell(6).numFmt = currencyNumFmt;
    }
    for (const rec of p.advance_recoveries) {
      const r = itemSheet.addRow([
        p.employee_code,
        p.staff_name,
        'Advance Recovery',
        `Given ${rec.given_on}`,
        rec.note ?? 'Monthly recovery installment',
        Number(rec.recovered_here),
      ]);
      r.getCell(6).numFmt = currencyNumFmt;
    }
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

/**
 * Server-rendered single employee PDF payslip built with PDFKit using SQL payslip snapshot data.
 */
export async function buildPayslipPdfBuffer(detail: PayslipDetailPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const p = detail.payslip;
    const monthLabel = formatMonthLabel(detail.run.month);
    const snap = p.structure_snapshot?.salary_structure;
    const basisText =
      snap?.day_basis === 'fixed'
        ? `Fixed (${snap.fixed_days ?? 26} days/month)`
        : `Calendar (${p.month_days} days)`;

    // Header banner
    doc.rect(40, 40, 515, 62).fill('#0f172a');
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(16)
      .text('GLA CANTEEN - SALARY PAYSLIP', 54, 52);
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor('#cbd5e1')
      .text(`Pay Period: ${monthLabel}   |   Canteen: ${detail.canteen.name}`, 54, 75);
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor('#38bdf8')
      .text(`STATUS: ${detail.run.status.toUpperCase()}`, 415, 55, { width: 125, align: 'right' });
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#cbd5e1')
      .text(p.paid_on ? `Paid On: ${p.paid_on}` : 'Payment Pending', 415, 73, {
        width: 125,
        align: 'right',
      });

    // Employee Profile Box
    let y = 118;
    doc.rect(40, y, 515, 74).stroke('#cbd5e1');
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(10)
      .text('Employee Details', 52, y + 8);
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
    doc.text(`Employee Code: ${detail.staff.employee_code}`, 52, y + 26);
    doc.text(`Employee Name: ${detail.staff.name}`, 52, y + 41);
    doc.text(`Designation: ${detail.staff.designation ?? 'Staff'}`, 52, y + 56);

    doc.text(`Assigned Canteen: ${detail.canteen.name}`, 300, y + 26);
    doc.text(`Joined On: ${detail.staff.joined_on}`, 300, y + 41);
    doc.text(`Pay Basis: ${basisText}`, 300, y + 56);

    // Attendance Breakdown Bar
    y += 88;
    doc.rect(40, y, 515, 54).fillAndStroke('#f8fafc', '#cbd5e1');
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(10)
      .text('Attendance Summary', 52, y + 8);
    const att = detail.attendance_breakdown;
    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    doc.text(
      `Month Days: ${p.month_days}   |   Paid Present: ${p.present_days}   |   Paid Leave: ${p.paid_leave_days}   |   Unpaid Days: ${p.unpaid_days}   |   Overtime: ${p.overtime_hours} hrs`,
      52,
      y + 24,
    );
    doc.text(
      `Detail — Present: ${att.present}, Half Day: ${att.half_day}, Paid Leave: ${att.paid_leave}, Unpaid Leave: ${att.unpaid_leave}, Week Off: ${att.week_off}, Holiday: ${att.holiday}, Absent: ${att.absent}`,
      52,
      y + 38,
    );

    // Two-column Earnings vs Deductions Table
    y += 68;
    const colW = 252;
    const earnLines = detail.lines.filter((l) => l.kind === 'earning');
    const dedLines = detail.lines.filter((l) => l.kind === 'deduction');

    const earnRows: [string, string][] = [
      ['Base Pay', formatPdfInr(p.base_pay)],
      ['Overtime Pay', formatPdfInr(p.overtime_pay)],
      ...earnLines.map((l): [string, string] => [l.label, formatPdfInr(l.amount)]),
    ];
    if (earnLines.length === 0 && Number(p.bonus) > 0) {
      earnRows.push(['Bonus / Custom Earnings', formatPdfInr(p.bonus)]);
    }

    const dedRows: [string, string][] = [
      ['PF (Employee)', formatPdfInr(p.pf_employee)],
      ['ESI (Employee)', formatPdfInr(p.esi_employee)],
      ['Advance Recovery', formatPdfInr(p.advance_recovery)],
      ...dedLines.map((l): [string, string] => [l.label, formatPdfInr(l.amount)]),
    ];
    if (dedLines.length === 0 && Number(p.other_deductions) > 0) {
      dedRows.push(['Other Deductions', formatPdfInr(p.other_deductions)]);
    }

    const rowHeight = 20;
    const maxBodyRows = Math.max(earnRows.length, dedRows.length);
    const tableHeight = 26 + maxBodyRows * rowHeight + 26;

    // Headers
    doc.rect(40, y, colW, 24).fill('#e2e8f0');
    doc.rect(303, y, colW, 24).fill('#e2e8f0');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10);
    doc.text('Earnings', 50, y + 7);
    doc.text('Amount', 200, y + 7, { width: 82, align: 'right' });
    doc.text('Deductions', 313, y + 7);
    doc.text('Amount', 463, y + 7, { width: 82, align: 'right' });

    // Body boxes
    doc.rect(40, y, colW, tableHeight).stroke('#cbd5e1');
    doc.rect(303, y, colW, tableHeight).stroke('#cbd5e1');

    doc.font('Helvetica').fontSize(9.5).fillColor('#1e293b');
    earnRows.forEach(([label, val], idx) => {
      const ry = y + 30 + idx * rowHeight;
      doc.text(label, 50, ry, { width: 145 });
      doc.text(val, 200, ry, { width: 82, align: 'right' });
    });

    dedRows.forEach(([label, val], idx) => {
      const ry = y + 30 + idx * rowHeight;
      doc.text(label, 313, ry, { width: 145 });
      doc.text(val, 463, ry, { width: 82, align: 'right' });
    });

    // Subtotals inside table bottom
    const totalY = y + tableHeight - 24;
    doc.rect(40, totalY, colW, 24).fillAndStroke('#f1f5f9', '#cbd5e1');
    doc.rect(303, totalY, colW, 24).fillAndStroke('#f1f5f9', '#cbd5e1');
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a');
    doc.text('Gross Pay', 50, totalY + 7);
    doc.text(formatPdfInr(p.gross_pay), 200, totalY + 7, { width: 82, align: 'right' });
    doc.text('Total Deductions', 313, totalY + 7);
    doc.text(formatPdfInr(p.total_deductions), 463, totalY + 7, { width: 82, align: 'right' });

    // Net Pay Highlight Banner
    y += tableHeight + 16;
    doc.rect(40, y, 515, 42).fill('#064e3b');
    doc
      .fillColor('#ecfdf5')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('NET PAYABLE', 54, y + 14);
    doc.fontSize(14).text(formatPdfInr(p.net_pay), 300, y + 13, { width: 240, align: 'right' });

    // Employer statutory & advance recovery notes
    y += 56;
    doc.rect(40, y, 515, 44).fillAndStroke('#f8fafc', '#cbd5e1');
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text('Employer Statutory Contributions (Non-Deductible)', 52, y + 8);
    doc
      .font('Helvetica')
      .fontSize(9)
      .fillColor('#334155')
      .text(
        `PF Employer Share: ${formatPdfInr(p.pf_employer)}   |   ESI Employer Share: ${formatPdfInr(p.esi_employer)}   |   Snapshot Base Rate: ${formatPdfInr(snap?.base_salary ?? 0)}`,
        52,
        y + 24,
      );

    if (detail.advance_recoveries.length > 0) {
      y += 56;
      doc
        .fillColor('#0f172a')
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text('Advance Recovery Breakdown', 40, y);
      y += 14;
      doc.font('Helvetica').fontSize(9).fillColor('#334155');
      for (const rec of detail.advance_recoveries) {
        doc.text(
          `- Advance on ${rec.given_on} (Original ${formatPdfInr(rec.original_amount)}): Recovered ${formatPdfInr(rec.recovered_here)}${rec.note ? ` (${rec.note})` : ''}`,
          44,
          y,
        );
        y += 13;
      }
    }

    // Footer
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#64748b')
      .text(
        `Payslip ID: ${p.id}   |   Run ID: ${detail.run.id}${p.structure_snapshot?.frozen_at ? `   |   Frozen At: ${p.structure_snapshot.frozen_at}` : '   |   Draft Preview'}`,
        40,
        780,
        { width: 515, align: 'center' },
      );

    doc.end();
  });
}
