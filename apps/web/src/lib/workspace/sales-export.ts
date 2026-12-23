import ExcelJS from 'exceljs';
import type { SaleRecordView, SalesSummaryMetrics } from './sales';

export interface SalesExportRow {
  canteen_name: string;
  business_date: string;
  sale_id: string;
  sale_primary_row: boolean;
  item_name: string;
  item_name_hindi: string;
  category_name: string;
  stock_mode: string;
  quantity: number | null;
  unit: string;
  unit_price: number | null;
  item_line_total: number | null;
  // Populated ONLY on the first row of each sale to prevent payment/total duplication:
  sale_total_amount: number | null;
  cash_amount: number | null;
  online_amount: number | null;
  other_amount: number | null;
  previous_day_adjustment: number | null;
  previous_day_reason: string;
  next_day_adjustment: number | null;
  next_day_reason: string;
  verification_status: string;
  verified_by: string;
  verified_at: string;
  sale_description: string;
}

/**
 * Produces strictly ONE row per sale item (or one header row if a sale has 0 items).
 * Payment totals, sale total, and day adjustment fields appear ONLY once per sale
 * (on the first item row) so summing any column yields the true total without duplication.
 */
export function buildSalesExportRows(sales: readonly SaleRecordView[]): SalesExportRow[] {
  const rows: SalesExportRow[] = [];

  for (const sale of sales) {
    const verificationStatus = sale.verified_by ? 'Verified' : 'Pending';

    if (sale.items.length === 0) {
      rows.push({
        canteen_name: sale.canteen_name,
        business_date: sale.business_date,
        sale_id: sale.id,
        sale_primary_row: true,
        item_name: '(No items)',
        item_name_hindi: '',
        category_name: '',
        stock_mode: '',
        quantity: null,
        unit: '',
        unit_price: null,
        item_line_total: null,
        sale_total_amount: sale.total_amount,
        cash_amount: sale.cash_amount,
        online_amount: sale.online_amount,
        other_amount: sale.other_amount,
        previous_day_adjustment: sale.previous_day_adjustment,
        previous_day_reason: sale.previous_day_reason ?? '',
        next_day_adjustment: sale.next_day_adjustment,
        next_day_reason: sale.next_day_reason ?? '',
        verification_status: verificationStatus,
        verified_by: sale.verified_by_label ?? '',
        verified_at: sale.verified_at ?? '',
        sale_description: sale.description ?? '',
      });
      continue;
    }

    sale.items.forEach((item, index) => {
      const isPrimary = index === 0;
      rows.push({
        canteen_name: sale.canteen_name,
        business_date: sale.business_date,
        sale_id: sale.id,
        sale_primary_row: isPrimary,
        item_name: item.item_name,
        item_name_hindi: item.item_name_hindi ?? '',
        category_name: item.category_name,
        stock_mode: item.stock_mode,
        quantity: item.quantity,
        unit: item.unit_abbreviation,
        unit_price: item.unit_price,
        item_line_total: item.total_price,
        sale_total_amount: isPrimary ? sale.total_amount : null,
        cash_amount: isPrimary ? sale.cash_amount : null,
        online_amount: isPrimary ? sale.online_amount : null,
        other_amount: isPrimary ? sale.other_amount : null,
        previous_day_adjustment: isPrimary ? sale.previous_day_adjustment : null,
        previous_day_reason: isPrimary ? (sale.previous_day_reason ?? '') : '',
        next_day_adjustment: isPrimary ? sale.next_day_adjustment : null,
        next_day_reason: isPrimary ? (sale.next_day_reason ?? '') : '',
        verification_status: isPrimary ? verificationStatus : '',
        verified_by: isPrimary ? (sale.verified_by_label ?? '') : '',
        verified_at: isPrimary ? (sale.verified_at ?? '') : '',
        sale_description: isPrimary ? (sale.description ?? '') : '',
      });
    });
  }

  return rows;
}

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const EXPORT_HEADERS = [
  'Canteen',
  'Business Date',
  'Sale ID',
  'Primary Sale Row',
  'Item Name',
  'Item Hindi Name',
  'Category',
  'Stock Mode',
  'Quantity',
  'Unit',
  'Unit Price',
  'Item Line Total',
  'Sale Total (Once Per Sale)',
  'Cash (Once Per Sale)',
  'Online (Once Per Sale)',
  'Other (Once Per Sale)',
  'Prev Day Adjustment (Once Per Sale)',
  'Prev Day Reason',
  'Next Day Adjustment (Once Per Sale)',
  'Next Day Reason',
  'Verification Status',
  'Verified By',
  'Verified At',
  'Description',
] as const;

export function formatSalesCsv(
  rows: readonly SalesExportRow[],
  summary: SalesSummaryMetrics,
  meta: { canteenName: string; from: string; to: string; serverBusinessDate: string },
): string {
  const lines: string[] = [];
  lines.push(EXPORT_HEADERS.map(csvCell).join(','));

  for (const r of rows) {
    lines.push(
      [
        r.canteen_name,
        r.business_date,
        r.sale_id,
        r.sale_primary_row ? 'YES' : 'NO',
        r.item_name,
        r.item_name_hindi,
        r.category_name,
        r.stock_mode,
        r.quantity,
        r.unit,
        r.unit_price,
        r.item_line_total,
        r.sale_total_amount,
        r.cash_amount,
        r.online_amount,
        r.other_amount,
        r.previous_day_adjustment,
        r.previous_day_reason,
        r.next_day_adjustment,
        r.next_day_reason,
        r.verification_status,
        r.verified_by,
        r.verified_at,
        r.sale_description,
      ]
        .map(csvCell)
        .join(','),
    );
  }

  lines.push('');
  lines.push(['Summary Metric', 'Value'].map(csvCell).join(','));
  const summaryRows: Array<[string, string | number]> = [
    ['Canteen', meta.canteenName],
    ['Date Range', `${meta.from} to ${meta.to}`],
    ['Server Business Date', meta.serverBusinessDate],
    ['Total Sales Count', summary.saleCount],
    ['Active Sale Days (days with sales)', summary.activeSaleDays],
    ['Calendar Days in Range', summary.calendarDays],
    ['Total Sales Amount', summary.totalSalesAmount],
    ['Items Subtotal', summary.itemsSubtotal],
    ['Total Cash', summary.totalCash],
    ['Total Online', summary.totalOnline],
    ['Total Other', summary.totalOther],
    ['Total Prev Day Adjustment', summary.totalPrevAdjustment],
    ['Total Next Day Adjustment', summary.totalNextAdjustment],
    ['Avg Daily Sales (Active Sale Days)', summary.avgDailySalesActiveDays],
    ['Avg Daily Sales (Calendar Days in Range)', summary.avgDailySalesCalendarDays],
  ];

  for (const [label, value] of summaryRows) {
    lines.push([csvCell(label), csvCell(value)].join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export async function buildSalesXlsxBuffer(
  rows: readonly SalesExportRow[],
  summary: SalesSummaryMetrics,
  meta: { canteenName: string; from: string; to: string; serverBusinessDate: string },
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GLA Canteen v2';
  workbook.created = new Date();

  const itemsSheet = workbook.addWorksheet('Sales Line Items');
  itemsSheet.addRow([...EXPORT_HEADERS]);
  itemsSheet.getRow(1).font = { bold: true };
  itemsSheet.views = [{ state: 'frozen', ySplit: 1 }];

  for (const r of rows) {
    itemsSheet.addRow([
      r.canteen_name,
      r.business_date,
      r.sale_id,
      r.sale_primary_row ? 'YES' : 'NO',
      r.item_name,
      r.item_name_hindi,
      r.category_name,
      r.stock_mode,
      r.quantity,
      r.unit,
      r.unit_price,
      r.item_line_total,
      r.sale_total_amount,
      r.cash_amount,
      r.online_amount,
      r.other_amount,
      r.previous_day_adjustment,
      r.previous_day_reason,
      r.next_day_adjustment,
      r.next_day_reason,
      r.verification_status,
      r.verified_by,
      r.verified_at,
      r.sale_description,
    ]);
  }

  const summarySheet = workbook.addWorksheet('Summary');
  summarySheet.addRow(['Metric', 'Value']);
  summarySheet.getRow(1).font = { bold: true };
  summarySheet.getColumn(1).width = 40;
  summarySheet.getColumn(2).width = 28;

  const summaryPairs: Array<[string, string | number]> = [
    ['Canteen', meta.canteenName],
    ['Date Range', `${meta.from} to ${meta.to}`],
    ['Server Business Date', meta.serverBusinessDate],
    ['Total Sales Count', summary.saleCount],
    ['Verified Sales', summary.verifiedCount],
    ['Pending Verification Sales', summary.unverifiedCount],
    ['Active Sale Days (days with sales)', summary.activeSaleDays],
    ['Calendar Days in Range', summary.calendarDays],
    ['Total Sales Amount', summary.totalSalesAmount],
    ['Items Subtotal', summary.itemsSubtotal],
    ['Total Cash', summary.totalCash],
    ['Total Online', summary.totalOnline],
    ['Total Other', summary.totalOther],
    ['Total Prev Day Adjustment', summary.totalPrevAdjustment],
    ['Total Next Day Adjustment', summary.totalNextAdjustment],
    ['Avg Daily Sales (Active Sale Days)', summary.avgDailySalesActiveDays],
    ['Avg Daily Sales (Calendar Days in Range)', summary.avgDailySalesCalendarDays],
  ];

  for (const [k, v] of summaryPairs) {
    summarySheet.addRow([k, v]);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
