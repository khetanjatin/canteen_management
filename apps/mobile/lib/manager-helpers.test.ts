import { describe, expect, it } from 'vitest';

import {
  buildDateChoicesFromServer,
  buildMonthChoicesFromServer,
  computeEffectiveAvailableStock,
  computeSaleTotalsAndSplit,
  computeSupplyValidationHint,
  groupSupplyRowsIntoBatches,
  mergeAllItemsWithStock,
} from './manager-helpers';

describe('manager mobile helpers', () => {
  it('builds 30-day date choices and 6-month choices crossing calendar boundaries', () => {
    const dates = buildDateChoicesFromServer('2026-01-03', 5);
    expect(dates).toEqual(['2026-01-03', '2026-01-02', '2026-01-01', '2025-12-31', '2025-12-30']);
    expect(buildDateChoicesFromServer('2026-12-21', 30)).toHaveLength(30);
    expect(buildMonthChoicesFromServer('2026-02-15', 3)).toEqual(['2026-02', '2026-01', '2025-12']);
  });

  it('merges all catalog items with stock rows and classifies low/critical thresholds', () => {
    const merged = mergeAllItemsWithStock({
      catalog: [
        {
          id: 'i1',
          name: 'Water',
          name_hindi: null,
          category_id: 'c1',
          category_name: 'Packaged',
          stock_mode: 'standard',
          unit_id: 'u1',
          unit_abbr: 'btl',
          mrp: 20,
          is_active: true,
        },
        {
          id: 'i2',
          name: 'Vending Coffee',
          name_hindi: null,
          category_id: 'c2',
          category_name: 'Vending',
          stock_mode: 'meter',
          unit_id: 'u2',
          unit_abbr: 'cup',
          mrp: 15,
          is_active: true,
        },
        {
          id: 'i3',
          name: 'Tea',
          name_hindi: null,
          category_id: 'c1',
          category_name: 'Beverages',
          stock_mode: 'standard',
          unit_id: 'u2',
          unit_abbr: 'cup',
          mrp: 10,
          is_active: true,
        },
      ],
      stockRows: [
        { canteen_id: 'can-1', item_id: 'i1', quantity: 4, updated_at: '2026-12-21T00:00:00Z' },
        { canteen_id: 'can-1', item_id: 'i2', quantity: 0, updated_at: '2026-12-21T00:00:00Z' },
      ],
      thresholds: { low_stock_threshold: 20, critical_stock_threshold: 5 },
      trackStock: true,
    });

    expect(merged).toHaveLength(3);
    expect(merged.find((m) => m.id === 'i1')?.severity).toBe('critical');
    expect(merged.find((m) => m.id === 'i2')?.severity).toBe('ok'); // meter exempt
    expect(merged.find((m) => m.id === 'i3')).toMatchObject({ quantity: 0, severity: 'critical' });
  });

  it('enforces supply negative correction guard above zero for standard tracked items', () => {
    expect(
      computeSupplyValidationHint({
        quantity: -6,
        currentStock: 5,
        stockMode: 'standard',
        trackStock: true,
      }).valid,
    ).toBe(false);

    expect(
      computeSupplyValidationHint({
        quantity: -5,
        currentStock: 5,
        stockMode: 'standard',
        trackStock: true,
      }).valid,
    ).toBe(true);

    expect(
      computeSupplyValidationHint({
        quantity: 0,
        currentStock: 5,
        stockMode: 'standard',
        trackStock: true,
      }).valid,
    ).toBe(false);
  });

  it('computes effective available stock on edit and reconciles payment split with prev adjustment', () => {
    expect(
      computeEffectiveAvailableStock({
        currentStock: 10,
        existingSaleQty: 8,
        stockMode: 'standard',
        trackStock: true,
      }),
    ).toBe(18);

    expect(
      computeEffectiveAvailableStock({
        currentStock: 0,
        existingSaleQty: 0,
        stockMode: 'meter',
        trackStock: true,
      }),
    ).toBeNull();

    const okSplit = computeSaleTotalsAndSplit({
      lines: [
        { quantity: 10, unit_price: 15 },
        { quantity: 5, unit_price: 10 },
      ],
      prevAdjustment: -10,
      cash: 120,
      online: 70,
      other: 0,
      tolerance: 0.01,
    });
    expect(okSplit).toEqual({
      itemsSubtotal: 200,
      saleTotal: 190,
      paidTotal: 190,
      remainingDiff: 0,
      isSplitValid: true,
    });

    const badSplit = computeSaleTotalsAndSplit({
      lines: [{ quantity: 2, unit_price: 50 }],
      prevAdjustment: 5,
      cash: 100,
      online: 0,
      other: 0,
      tolerance: 0.01,
    });
    expect(badSplit.isSplitValid).toBe(false);
    expect(badSplit.remainingDiff).toBe(5);
  });

  it('groups supply items into separate batches per submission and person', () => {
    const batches = groupSupplyRowsIntoBatches({
      canteenId: 'sub-1',
      canteens: [
        { id: 'main-1', name: 'Main Store' },
        { id: 'sub-1', name: 'Sub Canteen 1' },
      ],
      catalog: [
        {
          id: 'item-1',
          name: 'Water',
          name_hindi: null,
          category_id: 'cat-1',
          category_name: 'Beverages',
          stock_mode: 'standard',
          unit_id: 'unit-1',
          unit_abbr: 'btl',
          mrp: 20,
          is_active: true,
        },
        {
          id: 'item-2',
          name: 'Samosa',
          name_hindi: null,
          category_id: 'cat-2',
          category_name: 'Snacks',
          stock_mode: 'standard',
          unit_id: 'unit-2',
          unit_abbr: 'pcs',
          mrp: 15,
          is_active: true,
        },
      ],
      actorLabels: new Map([
        ['u1', 'Alice (@alice)'],
        ['u2', 'Bob (@bob)'],
      ]),
      supplies: [
        {
          id: 'sup-today',
          business_date: '2026-12-23',
          from_canteen_id: 'main-1',
          to_canteen_id: 'sub-1',
          created_by: 'u1',
          created_at: '2026-12-23T04:00:00Z',
        },
      ],
      supplyItems: [
        {
          id: 'si-1',
          supply_id: 'sup-today',
          batch_id: 'batch-a',
          item_id: 'item-1',
          quantity: 10,
          unit_price: 20,
          reversed_item_id: null,
          created_by: 'u1',
          created_at: '2026-12-23T04:00:00Z',
        },
        {
          id: 'si-2',
          supply_id: 'sup-today',
          batch_id: 'batch-a',
          item_id: 'item-2',
          quantity: 5,
          unit_price: 15,
          reversed_item_id: null,
          created_by: 'u1',
          created_at: '2026-12-23T04:00:00Z',
        },
        {
          id: 'si-3',
          supply_id: 'sup-today',
          batch_id: 'batch-b',
          item_id: 'item-1',
          quantity: 4,
          unit_price: 20,
          reversed_item_id: null,
          created_by: 'u2',
          created_at: '2026-12-23T09:00:00Z',
        },
      ],
    });

    expect(batches).toHaveLength(2);
    expect(batches[0]).toMatchObject({
      batch_id: 'batch-b',
      created_by_label: 'Bob (@bob)',
      net_quantity: 4,
      total_amount: 80,
    });
    expect(batches[0]?.lines).toHaveLength(1);
    expect(batches[1]).toMatchObject({
      batch_id: 'batch-a',
      created_by_label: 'Alice (@alice)',
      net_quantity: 15,
      total_amount: 275,
    });
    expect(batches[1]?.lines).toHaveLength(2);
  });
});
