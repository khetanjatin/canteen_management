import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { computeSalesSummary, type SaleRecordView } from './sales';
import { buildSalesExportRows, buildSalesXlsxBuffer, formatSalesCsv } from './sales-export';

const SAMPLE_SALES: SaleRecordView[] = [
  {
    id: 'sale-1',
    canteen_id: 'canteen-1',
    canteen_name: 'Block A Sub Canteen',
    business_date: '2026-12-18',
    total_amount: 360,
    cash_amount: 200,
    online_amount: 160,
    other_amount: 0,
    description: 'Day 1 counter',
    previous_day_adjustment: 10,
    previous_day_reason: 'Rounding',
    next_day_adjustment: -5,
    next_day_reason: 'Cash short',
    verified_by: 'admin-1',
    verified_by_label: 'Admin (@canteen_admin)',
    verified_at: '2026-12-18T18:00:00Z',
    created_by_label: 'Manager (@block_a_mgr)',
    items_subtotal: 350,
    items: [
      {
        id: 'si-1',
        item_id: 'item-tea',
        item_name: 'Masala Tea',
        item_name_hindi: 'मसाला चाय',
        category_name: 'Beverages',
        stock_mode: 'standard',
        unit_abbreviation: 'cup',
        quantity: 20,
        unit_price: 10,
        total_price: 200,
      },
      {
        id: 'si-2',
        item_id: 'item-samosa',
        item_name: 'Samosa',
        item_name_hindi: 'समोसा',
        category_name: 'Snacks',
        stock_mode: 'standard',
        unit_abbreviation: 'pcs',
        quantity: 10,
        unit_price: 15,
        total_price: 150,
      },
    ],
  },
  {
    id: 'sale-2',
    canteen_id: 'canteen-1',
    canteen_name: 'Block A Sub Canteen',
    business_date: '2026-12-20',
    total_amount: 150,
    cash_amount: 100,
    online_amount: 50,
    other_amount: 0,
    description: 'Day 2 counter',
    previous_day_adjustment: -5,
    previous_day_reason: 'Cash short',
    next_day_adjustment: 0,
    next_day_reason: null,
    verified_by: null,
    verified_by_label: null,
    verified_at: null,
    created_by_label: 'Manager (@block_a_mgr)',
    items_subtotal: 155,
    items: [
      {
        id: 'si-3',
        item_id: 'item-coffee',
        item_name: 'Vending Coffee Cup',
        item_name_hindi: 'वेंडिंग कॉफी',
        category_name: 'Vending & Machines',
        stock_mode: 'meter',
        unit_abbreviation: 'cup',
        quantity: 5,
        unit_price: 15,
        total_price: 75,
      },
      {
        id: 'si-4',
        item_id: 'item-water',
        item_name: 'Mineral Water 1L',
        item_name_hindi: 'मिनरल वाटर',
        category_name: 'Packaged Goods',
        stock_mode: 'standard',
        unit_abbreviation: 'btl',
        quantity: 4,
        unit_price: 20,
        total_price: 80,
      },
    ],
  },
];

describe('Sales summary averages & non-duplicated CSV/XLSX exports', () => {
  it('computes Avg Daily Sales over active sale days separately from calendar days in range', () => {
    // Date range has 4 calendar days (Dec 17..Dec 20), but sales only exist on 2 days (Dec 18 & Dec 20)
    // Total sales = 360 + 150 = 510 -> Active avg = 255.00, Calendar avg = 127.50
    const summary = computeSalesSummary(SAMPLE_SALES, '2026-12-17', '2026-12-20');

    expect(summary.totalSalesAmount).toBe(510);
    expect(summary.activeSaleDays).toBe(2);
    expect(summary.calendarDays).toBe(4);
    expect(summary.avgDailySalesActiveDays).toBe(255);
    expect(summary.avgDailySalesCalendarDays).toBe(127.5);
  });

  it('produces one row per sale item with payment/sale totals populated only once per sale', () => {
    const rows = buildSalesExportRows(SAMPLE_SALES);

    expect(rows).toHaveLength(4);
    expect(rows.filter((r) => r.sale_primary_row)).toHaveLength(2);

    // Summing payment and total columns across all rows must equal the exact non-duplicated sum
    const sumCash = rows.reduce((acc, r) => acc + (r.cash_amount ?? 0), 0);
    const sumOnline = rows.reduce((acc, r) => acc + (r.online_amount ?? 0), 0);
    const sumSaleTotal = rows.reduce((acc, r) => acc + (r.sale_total_amount ?? 0), 0);
    const sumItems = rows.reduce((acc, r) => acc + (r.item_line_total ?? 0), 0);

    expect(sumCash).toBe(300);
    expect(sumOnline).toBe(210);
    expect(sumSaleTotal).toBe(510);
    expect(sumItems).toBe(505);

    // Secondary item rows must not duplicate sale-level payment figures
    expect(rows[1]!.sale_primary_row).toBe(false);
    expect(rows[1]!.cash_amount).toBeNull();
    expect(rows[1]!.sale_total_amount).toBeNull();
  });

  it('generates valid CSV and XLSX workbooks without payment duplication', async () => {
    const summary = computeSalesSummary(SAMPLE_SALES, '2026-12-17', '2026-12-20');
    const rows = buildSalesExportRows(SAMPLE_SALES);
    const meta = {
      canteenName: 'Block A Sub Canteen',
      from: '2026-12-17',
      to: '2026-12-20',
      serverBusinessDate: '2026-12-20',
    };

    const csv = formatSalesCsv(rows, summary, meta);
    expect(csv).toContain('Avg Daily Sales (Active Sale Days),255');
    expect(csv).toContain('Avg Daily Sales (Calendar Days in Range),127.5');
    expect(csv).toContain('Masala Tea,मसाला चाय');

    const buffer = await buildSalesXlsxBuffer(rows, summary, meta);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);

    const itemsSheet = wb.getWorksheet('Sales Line Items');
    const summarySheet = wb.getWorksheet('Summary');
    expect(itemsSheet).toBeDefined();
    expect(summarySheet).toBeDefined();

    // 1 header row + 4 item rows
    expect(itemsSheet!.rowCount).toBe(5);
    // Row 2 = primary row of sale-1 (cash_amount col 14 = 200); Row 3 = second item of sale-1 (blank)
    expect(itemsSheet!.getRow(2).getCell(14).value).toBe(200);
    expect(itemsSheet!.getRow(3).getCell(14).value).toBeNull();
  });
});
