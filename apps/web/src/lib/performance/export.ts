import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { formatMonthLabel, formatPdfInr } from '@/lib/payroll/helpers';
import type { PerformanceModulePayload } from './server';

/**
 * Generates an XLSX report for a single staff member's 6-12 month scorecard & stats.
 */
export async function buildStaffPerformanceXlsxBuffer(
  payload: PerformanceModulePayload,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GLA Canteen v2';
  wb.created = new Date();

  const staff = payload.selectedStaffProfile;
  const currencyNumFmt = '₹#,##0.00';

  const summarySheet = wb.addWorksheet('Staff Scorecard');
  summarySheet.columns = [{ width: 30 }, { width: 28 }, { width: 24 }, { width: 24 }];
  summarySheet.addRow(['GLA Canteen — Staff Performance Report']).font = { bold: true, size: 14 };
  summarySheet.addRow([
    'Staff Member',
    staff ? `${staff.employee_code} — ${staff.staff_name}` : 'N/A',
    'Focus Month',
    formatMonthLabel(payload.filters.month),
  ]);
  summarySheet.addRow([
    'Canteen & Designation',
    staff ? `${staff.canteen_name} (${staff.designation ?? 'Staff'})` : 'N/A',
    'Trend Window',
    `${payload.filters.months} Months`,
  ]);
  summarySheet.addRow([]);

  if (staff) {
    const kpiHead = summarySheet.addRow(['Scorecard Metric', 'Value', 'Active Rule / Note']);
    kpiHead.font = { bold: true };
    summarySheet.addRow(['Attendance %', staff.attendance_pct ?? 'N/A', 'From staff_month_stats']);
    summarySheet.addRow([
      'Punctuality %',
      staff.punctuality_pct ?? 'N/A',
      `Late grace: ${payload.thresholds.late_grace_minutes} min`,
    ]);
    summarySheet.addRow([
      'Present / Half / Leave / Absent',
      `${staff.present_days} / ${staff.half_days} / ${staff.leave_days} / ${staff.absent_days}`,
      'Days in focus month',
    ]);
    summarySheet.addRow([
      'Late Check-ins / Late Minutes',
      `${staff.late_count} (${staff.late_minutes} min)`,
      payload.thresholds.late_count_month.enabled
        ? `Threshold: ${payload.thresholds.late_count_month.threshold}`
        : 'Rule disabled',
    ]);
    summarySheet.addRow([
      'Overtime Minutes / Hours',
      `${staff.overtime_minutes} min (${staff.overtime_hours} hrs)`,
      payload.thresholds.overtime_spike.enabled
        ? `Threshold: ${payload.thresholds.overtime_spike.threshold} min`
        : 'Rule disabled',
    ]);
    const advRow = summarySheet.addRow([
      'Outstanding Advance Balance',
      staff.outstanding_advance,
      payload.thresholds.advance_ratio.enabled
        ? `Max ratio: ${((payload.thresholds.advance_ratio.threshold ?? 0) * 100).toFixed(0)}%`
        : 'Rule disabled',
    ]);
    advRow.getCell(2).numFmt = currencyNumFmt;
    summarySheet.addRow([
      'Breached Alert Rules',
      staff.breached_rules.length > 0 ? staff.breached_rules.join('; ') : 'None',
      'Evaluated against alert_rules',
    ]);
  }

  const trendSheet = wb.addWorksheet('Monthly Trend');
  trendSheet.columns = [
    { width: 14 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
  ];
  const tHead = trendSheet.addRow([
    'Month',
    'Attendance %',
    'Punctuality %',
    'Present',
    'Half Day',
    'Leave',
    'Absent',
    'Late Count',
    'Late Mins',
    'Overtime Mins',
  ]);
  tHead.font = { bold: true };
  for (const pt of payload.selectedStaffTrend) {
    trendSheet.addRow([
      pt.monthLabel,
      pt.attendance_pct ?? '-',
      pt.punctuality_pct ?? '-',
      pt.present_days,
      pt.half_days,
      pt.leave_days,
      pt.absent_days,
      pt.late_count,
      pt.late_minutes,
      pt.overtime_minutes,
    ]);
  }

  const alertSheet = wb.addWorksheet('Staff Alerts & Streaks');
  alertSheet.columns = [{ width: 20 }, { width: 14 }, { width: 48 }, { width: 22 }];
  alertSheet.addRow(['Rule Key', 'Severity', 'Message', 'Created / Status']).font = { bold: true };
  const staffAlerts = payload.alerts.filter((a) => a.staff_id === payload.filters.staffId);
  for (const a of staffAlerts) {
    alertSheet.addRow([
      a.rule_key,
      a.severity.toUpperCase(),
      a.message,
      a.resolved_at ? `Resolved (${a.resolved_at})` : a.is_snoozed ? 'Snoozed' : 'Active',
    ]);
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

/**
 * Generates a server-rendered PDF report for a single staff member's performance scorecard & trends.
 */
export async function buildStaffPerformancePdfBuffer(
  payload: PerformanceModulePayload,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const staff = payload.selectedStaffProfile;
    const streak = payload.absencePatterns.streaks.find(
      (s) => s.staff_id === payload.filters.staffId,
    );

    doc.rect(40, 40, 515, 58).fill('#0f172a');
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(15)
      .text('GLA CANTEEN - STAFF PERFORMANCE REPORT', 54, 52);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#cbd5e1')
      .text(
        `Focus Month: ${formatMonthLabel(payload.filters.month)}   |   Window: ${payload.filters.months} Months   |   As of: ${payload.serverBusinessDate}`,
        54,
        74,
      );

    let y = 114;
    if (!staff) {
      doc.fillColor('#0f172a').fontSize(11).text('No staff record selected.', 40, y);
      doc.end();
      return;
    }

    doc.rect(40, y, 515, 76).fillAndStroke('#f8fafc', '#cbd5e1');
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(`${staff.employee_code} - ${staff.staff_name}`, 52, y + 10);
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
    doc.text(
      `Canteen: ${staff.canteen_name}   |   Designation: ${staff.designation ?? 'Staff'}`,
      52,
      y + 28,
    );
    doc.text(
      `Attendance: ${staff.attendance_pct ?? 'N/A'}%   |   Punctuality: ${staff.punctuality_pct ?? 'N/A'}%   |   Late: ${staff.late_count} (${staff.late_minutes} min)`,
      52,
      y + 43,
    );
    doc.text(
      `Overtime: ${staff.overtime_hours} hrs   |   Outstanding Advance: ${formatPdfInr(staff.outstanding_advance)}   |   Max Absent Streak: ${streak?.max_streak ?? 0}d`,
      52,
      y + 58,
    );

    y += 92;
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text(`Active Alert Rules & Thresholds (${payload.filters.months}-Month Evaluation)`, 40, y);
    y += 16;
    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    doc.text(
      `Late Grace Setting: ${payload.thresholds.late_grace_minutes} min  |  Max Late/Mo: ${payload.thresholds.late_count_month.threshold ?? 'Off'}  |  Absent Streak: ${payload.thresholds.absent_streak.threshold ?? 'Off'}d  |  OT Spike: ${payload.thresholds.overtime_spike.threshold ?? 'Off'}m  |  Advance Ratio: ${payload.thresholds.advance_ratio.threshold ? `${(payload.thresholds.advance_ratio.threshold * 100).toFixed(0)}%` : 'Off'}`,
      40,
      y,
    );
    y += 14;
    doc
      .fillColor(staff.breached_rules.length > 0 ? '#b91c1c' : '#047857')
      .font('Helvetica-Bold')
      .text(
        staff.breached_rules.length > 0
          ? `Threshold Breaches: ${staff.breached_rules.join(', ')}`
          : 'Threshold Status: All active thresholds clear for selected month.',
        40,
        y,
      );

    y += 24;
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text(`${payload.filters.months}-Month Trend (staff_month_stats)`, 40, y);
    y += 16;

    doc.rect(40, y, 515, 22).fill('#e2e8f0');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.5);
    doc.text('Month', 48, y + 7);
    doc.text('Att %', 120, y + 7);
    doc.text('Punc %', 170, y + 7);
    doc.text('Pres', 225, y + 7);
    doc.text('Half', 265, y + 7);
    doc.text('Leave', 305, y + 7);
    doc.text('Absent', 350, y + 7);
    doc.text('Late (m)', 400, y + 7);
    doc.text('OT (hrs)', 475, y + 7);
    y += 22;

    doc.font('Helvetica').fontSize(8.5).fillColor('#1e293b');
    for (const pt of payload.selectedStaffTrend) {
      if (y > 740) {
        doc.addPage();
        y = 44;
      }
      doc.rect(40, y, 515, 19).stroke('#e2e8f0');
      doc.text(pt.monthLabel, 48, y + 5);
      doc.text(pt.attendance_pct !== null ? `${pt.attendance_pct}%` : '-', 120, y + 5);
      doc.text(pt.punctuality_pct !== null ? `${pt.punctuality_pct}%` : '-', 170, y + 5);
      doc.text(String(pt.present_days), 225, y + 5);
      doc.text(String(pt.half_days), 265, y + 5);
      doc.text(String(pt.leave_days), 305, y + 5);
      doc.text(String(pt.absent_days), 350, y + 5);
      doc.text(`${pt.late_count} (${pt.late_minutes}m)`, 400, y + 5);
      doc.text(`${pt.overtime_hours}h`, 475, y + 5);
      y += 19;
    }

    doc.end();
  });
}

/**
 * Generates an XLSX report for canteen comparison, rankings, cost/sales ratios, and absence patterns.
 */
export async function buildCanteenPerformanceXlsxBuffer(
  payload: PerformanceModulePayload,
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GLA Canteen v2';
  wb.created = new Date();
  const currencyNumFmt = '₹#,##0.00';

  // Sheet 1: Canteen Comparison
  const compSheet = wb.addWorksheet('Canteen Comparison');
  compSheet.columns = [
    { width: 24 },
    { width: 10 },
    { width: 12 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 15 },
    { width: 16 },
  ];
  compSheet.addRow([
    `GLA Canteen Performance Report — ${formatMonthLabel(payload.filters.month)}`,
  ]).font = { bold: true, size: 14 };
  compSheet.addRow([
    'Scope Canteen',
    payload.filters.canteenId === 'all'
      ? 'All Canteens'
      : (payload.canteens.find((c) => c.id === payload.filters.canteenId)?.name ?? 'Selected'),
    'Designation Filter',
    payload.filters.designation,
  ]);
  compSheet.addRow([]);

  const cHead = compSheet.addRow([
    'Canteen',
    'Type',
    'Staff',
    'Avg Att %',
    'Avg Punc %',
    'OT Hours',
    'Payroll Cost',
    'Sales Revenue',
    'Cost / Sales %',
    'Sales / Staffed Day',
  ]);
  cHead.font = { bold: true };
  for (const c of payload.canteenComparison) {
    const r = compSheet.addRow([
      c.canteen_name,
      c.type.toUpperCase(),
      c.staff_count,
      c.avg_attendance_pct ?? '-',
      c.avg_punctuality_pct ?? '-',
      c.total_overtime_hours,
      c.payroll_cost,
      c.sales_total,
      c.cost_vs_sales_pct ?? '-',
      c.avg_sales_per_staffed_day ?? '-',
    ]);
    r.getCell(7).numFmt = currencyNumFmt;
    r.getCell(8).numFmt = currencyNumFmt;
    if (c.avg_sales_per_staffed_day !== null) r.getCell(10).numFmt = currencyNumFmt;
  }

  // Sheet 2: Monthly Trends
  const mSheet = wb.addWorksheet('Cost & Sales Trends');
  mSheet.columns = [
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 15 },
    { width: 14 },
    { width: 18 },
  ];
  mSheet.addRow([
    'Month',
    'Payroll Cost',
    'Sales Total',
    'Cost / Sales %',
    'OT Hours',
    'Sales / Staffed Day',
  ]).font = {
    bold: true,
  };
  for (const m of payload.monthlyTrends) {
    const r = mSheet.addRow([
      m.monthLabel,
      m.payroll_cost,
      m.sales_total,
      m.cost_vs_sales_pct ?? '-',
      m.overtime_hours,
      m.avg_sales_per_staffed_day ?? '-',
    ]);
    r.getCell(2).numFmt = currencyNumFmt;
    r.getCell(3).numFmt = currencyNumFmt;
    if (m.avg_sales_per_staffed_day !== null) r.getCell(6).numFmt = currencyNumFmt;
  }

  // Sheet 3: Staff Rankings
  const rSheet = wb.addWorksheet('Staff Rankings');
  rSheet.columns = [
    { width: 12 },
    { width: 22 },
    { width: 18 },
    { width: 22 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 28 },
  ];
  rSheet.addRow([
    'Emp Code',
    'Staff Name',
    'Designation',
    'Canteen',
    'Att %',
    'Punc %',
    'Att Delta %',
    'Absent Days',
    'Late Count',
    'Threshold Breaches',
  ]).font = { bold: true };
  for (const s of payload.rankings.allRanked) {
    rSheet.addRow([
      s.employee_code,
      s.staff_name,
      s.designation ?? '',
      s.canteen_name,
      s.attendance_pct ?? '-',
      s.punctuality_pct ?? '-',
      s.attendance_delta ?? '-',
      s.absent_days,
      s.late_count,
      s.breached_rules.join('; ') || 'Clear',
    ]);
  }

  // Sheet 4: Daily Productivity
  const dSheet = wb.addWorksheet('Day Productivity');
  dSheet.columns = [{ width: 14 }, { width: 24 }, { width: 16 }, { width: 14 }, { width: 18 }];
  dSheet.addRow([
    'Business Date',
    'Canteen',
    'Sales Total',
    'Staff Present',
    'Sales / Staff',
  ]).font = {
    bold: true,
  };
  for (const d of payload.dailyProductivitySeries) {
    const r = dSheet.addRow([
      d.business_date,
      d.canteen_name,
      d.total_amount,
      d.staff_present,
      d.sales_per_staff ?? '-',
    ]);
    r.getCell(3).numFmt = currencyNumFmt;
    if (d.sales_per_staff !== null) r.getCell(5).numFmt = currencyNumFmt;
  }

  // Sheet 5: Absence Heatmap & Streaks
  const aSheet = wb.addWorksheet('Absence Heatmap');
  aSheet.columns = [
    { width: 12 },
    { width: 22 },
    { width: 22 },
    { width: 8 },
    { width: 8 },
    { width: 8 },
    { width: 8 },
    { width: 8 },
    { width: 8 },
    { width: 8 },
    { width: 12 },
  ];
  aSheet.addRow([
    'Code',
    'Staff',
    'Canteen',
    'Mon',
    'Tue',
    'Wed',
    'Thu',
    'Fri',
    'Sat',
    'Sun',
    'Total Absent',
  ]).font = {
    bold: true,
  };
  for (const h of payload.absencePatterns.staffWeekdayMatrix) {
    aSheet.addRow([
      h.employee_code,
      h.staff_name,
      h.canteen_name,
      ...h.countsByWeekday,
      h.total_absent,
    ]);
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

/**
 * Generates a server-rendered PDF performance report per canteen (or all canteens).
 */
export async function buildCanteenPerformancePdfBuffer(
  payload: PerformanceModulePayload,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err: Error) => reject(err));

    const scopeLabel =
      payload.filters.canteenId === 'all'
        ? 'All Canteens'
        : (payload.canteens.find((c) => c.id === payload.filters.canteenId)?.name ?? 'Canteen');

    doc.rect(40, 40, 515, 58).fill('#0f172a');
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(15)
      .text('GLA CANTEEN - PERFORMANCE & PRODUCTIVITY REPORT', 54, 52);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#cbd5e1')
      .text(
        `Scope: ${scopeLabel}   |   Month: ${formatMonthLabel(payload.filters.month)}   |   Designation: ${payload.filters.designation}`,
        54,
        74,
      );

    let y = 114;
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text('Canteen Comparison', 40, y);
    y += 16;

    doc.rect(40, y, 515, 22).fill('#e2e8f0');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.5);
    doc.text('Canteen', 48, y + 7);
    doc.text('Staff', 180, y + 7);
    doc.text('Att %', 220, y + 7);
    doc.text('Payroll Cost', 270, y + 7);
    doc.text('Sales', 355, y + 7);
    doc.text('Cost/Sales', 430, y + 7);
    doc.text('Sales/Staff', 492, y + 7);
    y += 22;

    doc.font('Helvetica').fontSize(8.5).fillColor('#1e293b');
    for (const c of payload.canteenComparison) {
      doc.rect(40, y, 515, 20).stroke('#e2e8f0');
      doc.text(c.canteen_name, 48, y + 6, { width: 125 });
      doc.text(String(c.staff_count), 180, y + 6);
      doc.text(c.avg_attendance_pct !== null ? `${c.avg_attendance_pct}%` : '-', 220, y + 6);
      doc.text(formatPdfInr(c.payroll_cost), 270, y + 6, { width: 80 });
      doc.text(formatPdfInr(c.sales_total), 355, y + 6, { width: 70 });
      doc.text(c.cost_vs_sales_pct !== null ? `${c.cost_vs_sales_pct}%` : '-', 430, y + 6);
      doc.text(
        c.avg_sales_per_staffed_day !== null ? formatPdfInr(c.avg_sales_per_staffed_day) : '-',
        492,
        y + 6,
        { width: 60 },
      );
      y += 20;
    }

    y += 18;
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text('Top Performers', 40, y);
    y += 14;
    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    for (const r of payload.rankings.topPerformers.slice(0, 5)) {
      doc.text(
        `- ${r.employee_code} ${r.staff_name} (${r.canteen_name}): Att ${r.attendance_pct ?? '-'}%, Punc ${r.punctuality_pct ?? '-'}%, Absent ${r.absent_days}d`,
        46,
        y,
      );
      y += 13;
    }

    y += 12;
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('Most Improved vs Prior Month', 40, y);
    y += 14;
    doc.font('Helvetica').fontSize(9).fillColor('#334155');
    for (const r of payload.rankings.mostImproved.slice(0, 5)) {
      const sign = (r.attendance_delta ?? 0) >= 0 ? '+' : '';
      doc.text(
        `- ${r.employee_code} ${r.staff_name}: ${sign}${r.attendance_delta ?? 0}% attendance change (now ${r.attendance_pct ?? '-'}%)`,
        46,
        y,
      );
      y += 13;
    }

    y += 12;
    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('Active Thresholds (alert_rules & app_settings)', 40, y);
    y += 14;
    doc.font('Helvetica').fontSize(8.5).fillColor('#475569');
    doc.text(
      `Late Grace: ${payload.thresholds.late_grace_minutes} min | Late/Mo: ${payload.thresholds.late_count_month.threshold ?? 'Off'} | Absent Streak: ${payload.thresholds.absent_streak.threshold ?? 'Off'}d | OT Spike: ${payload.thresholds.overtime_spike.threshold ?? 'Off'}m | Advance Ratio: ${payload.thresholds.advance_ratio.threshold ?? 'Off'}`,
      40,
      y,
    );

    doc.end();
  });
}
