import {
  isPaymentSplitValid,
  round2,
  sumMoney,
  type Category,
  type Item,
  type SaleWithItems,
  type Stock,
  type StockHistory,
  type StockMode,
  type Unit,
} from '@gla-canteen/shared';

export interface OperationalThresholds {
  timezone: string;
  business_day_cutoff_hours: number;
  history_default_days: number;
  low_stock_threshold: number;
  critical_stock_threshold: number;
  payment_tolerance: number;
  attendance_edit_window_days?: number;
  late_grace_minutes?: number;
}

export interface CatalogItemView {
  id: string;
  name: string;
  name_hindi: string | null;
  category_id: string;
  category_name: string;
  stock_mode: StockMode;
  unit_id: string;
  unit_abbr: string;
  mrp: number;
  is_active: boolean;
}

export interface ManagerStockRow extends CatalogItemView {
  quantity: number;
  severity: 'ok' | 'low' | 'critical';
  history_today?: StockHistory | null;
}

export interface ManagerSupplyLineView {
  id: string;
  item_id: string;
  item_name: string;
  item_name_hindi: string | null;
  unit_abbr: string;
  quantity: number;
  unit_price: number;
  reversed_item_id: string | null;
  is_reversed_original: boolean;
}

export interface ManagerSupplyView {
  id: string;
  supply_id: string;
  batch_id: string;
  business_date: string;
  from_canteen_id: string;
  from_canteen_name: string;
  to_canteen_id: string;
  to_canteen_name: string;
  direction: 'inbound' | 'outbound';
  net_quantity: number;
  total_amount: number;
  correction_count: number;
  created_by_label: string;
  created_at: string;
  lines: ManagerSupplyLineView[];
}

export interface ManagerSaleView extends SaleWithItems {
  created_by_label?: string | null;
  verified_by_label?: string | null;
}

export interface EditableSaleLine {
  item_id: string;
  item_name: string;
  unit_abbr: string;
  stock_mode: StockMode;
  quantity: number;
  unit_price: number;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y = 2026, m = 1, d = 1] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export interface SupplyHeaderInput {
  id: string;
  business_date: string;
  from_canteen_id: string;
  to_canteen_id: string;
  created_by: string;
  created_at: string;
}

export interface SupplyLineInput {
  id: string;
  supply_id: string;
  batch_id?: string | null;
  item_id: string;
  quantity: number | string;
  unit_price: number | string;
  reversed_item_id: string | null;
  created_by: string;
  created_at: string;
}

export function groupSupplyRowsIntoBatches(params: {
  canteenId: string;
  supplies: readonly SupplyHeaderInput[];
  supplyItems: readonly SupplyLineInput[];
  canteens: readonly { id: string; name: string }[];
  catalog: readonly CatalogItemView[];
  actorLabels: ReadonlyMap<string, string>;
}): ManagerSupplyView[] {
  const reversedIds = new Set(
    params.supplyItems.map((r) => r.reversed_item_id).filter((x): x is string => Boolean(x)),
  );
  const supplyMap = new Map(params.supplies.map((s) => [s.id, s]));
  const canteenMap = new Map(params.canteens.map((c) => [c.id, c.name]));
  const catMap = new Map(params.catalog.map((i) => [i.id, i]));

  const batches = new Map<
    string,
    {
      supply: SupplyHeaderInput;
      batchId: string;
      createdBy: string;
      createdAt: string;
      lines: ManagerSupplyLineView[];
    }
  >();

  for (const row of params.supplyItems) {
    const supply = supplyMap.get(row.supply_id);
    if (!supply) continue;

    const batchId = row.batch_id ?? `${row.created_by}::${row.created_at}`;
    const key = `${supply.id}::${batchId}`;
    const cat = catMap.get(row.item_id);

    const existing = batches.get(key) ?? {
      supply,
      batchId,
      createdBy: row.created_by,
      createdAt: row.created_at,
      lines: [],
    };

    existing.lines.push({
      id: row.id,
      item_id: row.item_id,
      item_name: cat?.name ?? 'Catalog Item',
      item_name_hindi: cat?.name_hindi ?? null,
      unit_abbr: cat?.unit_abbr ?? 'unit',
      quantity: Number(row.quantity),
      unit_price: Number(row.unit_price),
      reversed_item_id: row.reversed_item_id,
      is_reversed_original: reversedIds.has(row.id),
    });
    if (row.created_at < existing.createdAt) {
      existing.createdAt = row.created_at;
    }
    batches.set(key, existing);
  }

  return Array.from(batches.entries())
    .map(([key, group]): ManagerSupplyView => {
      const { supply, batchId, createdBy, createdAt, lines } = group;
      return {
        id: key,
        supply_id: supply.id,
        batch_id: batchId,
        business_date: supply.business_date,
        from_canteen_id: supply.from_canteen_id,
        from_canteen_name: canteenMap.get(supply.from_canteen_id) ?? 'Unknown',
        to_canteen_id: supply.to_canteen_id,
        to_canteen_name: canteenMap.get(supply.to_canteen_id) ?? 'Unknown',
        direction: supply.to_canteen_id === params.canteenId ? 'inbound' : 'outbound',
        net_quantity: round2(lines.reduce((acc, r) => acc + r.quantity, 0)),
        total_amount: round2(lines.reduce((acc, r) => acc + r.quantity * r.unit_price, 0)),
        correction_count: lines.filter((r) => r.quantity < 0 || Boolean(r.reversed_item_id)).length,
        created_by_label: params.actorLabels.get(createdBy) ?? createdBy.slice(0, 8),
        created_at: createdAt,
        lines,
      };
    })
    .sort((a, b) => {
      const byDate = b.business_date.localeCompare(a.business_date);
      if (byDate !== 0) return byDate;
      return b.created_at.localeCompare(a.created_at);
    });
}

export function buildDateChoicesFromServer(todayBusinessDate: string, days = 30): string[] {
  const safeDays = Math.max(1, Math.min(90, days));
  const dates: string[] = [];
  for (let i = 0; i < safeDays; i++) {
    dates.push(shiftIsoDate(todayBusinessDate, -i));
  }
  return dates;
}

export function buildMonthChoicesFromServer(todayBusinessDate: string, count = 6): string[] {
  const [y = 2026, m = 1] = todayBusinessDate.split('-').map(Number);
  const months: string[] = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(Date.UTC(y, m - 1 - i, 1));
    months.push(dt.toISOString().slice(0, 7));
  }
  return months;
}

export function buildCatalogItemViews(
  items: readonly Item[],
  categories: readonly Category[],
  units: readonly Unit[],
): CatalogItemView[] {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const unitMap = new Map(units.map((u) => [u.id, u]));

  return items
    .filter((i) => i.is_active)
    .map((i) => {
      const cat = catMap.get(i.category_id);
      const unit = unitMap.get(i.unit_id);
      return {
        id: i.id,
        name: i.name,
        name_hindi: i.name_hindi,
        category_id: i.category_id,
        category_name: cat?.name ?? 'General',
        stock_mode: cat?.stock_mode ?? 'standard',
        unit_id: i.unit_id,
        unit_abbr: unit?.abbreviation ?? 'unit',
        mrp: Number(i.mrp),
        is_active: i.is_active,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function mergeAllItemsWithStock(params: {
  catalog: readonly CatalogItemView[];
  stockRows: readonly Stock[];
  historyRows?: readonly StockHistory[];
  thresholds: Pick<OperationalThresholds, 'low_stock_threshold' | 'critical_stock_threshold'>;
  trackStock: boolean;
}): ManagerStockRow[] {
  const stockByItem = new Map(params.stockRows.map((s) => [s.item_id, Number(s.quantity)]));
  const historyByItem = new Map((params.historyRows ?? []).map((h) => [h.item_id, h]));

  return params.catalog.map((item) => {
    const qty = stockByItem.get(item.id) ?? 0;
    let severity: ManagerStockRow['severity'] = 'ok';
    if (params.trackStock && item.stock_mode === 'standard') {
      if (qty <= params.thresholds.critical_stock_threshold) {
        severity = 'critical';
      } else if (qty <= params.thresholds.low_stock_threshold) {
        severity = 'low';
      }
    }

    return {
      ...item,
      quantity: qty,
      severity,
      history_today: historyByItem.get(item.id) ?? null,
    };
  });
}

export function computeSupplyValidationHint(params: {
  quantity: number;
  currentStock: number;
  stockMode: StockMode;
  trackStock: boolean;
}): { valid: boolean; warning: string | null } {
  const { quantity, currentStock, stockMode, trackStock } = params;
  if (!Number.isFinite(quantity) || quantity === 0) {
    return { valid: false, warning: 'Supply quantity must be non-zero.' };
  }
  if (quantity < 0 && trackStock && stockMode === 'standard') {
    const projected = currentStock + quantity;
    if (projected < 0) {
      return {
        valid: false,
        warning: `Negative correction (${quantity}) exceeds current stock (${currentStock}); projected stock (${projected}) cannot go below 0.`,
      };
    }
  }
  return { valid: true, warning: null };
}

/**
 * Computes effective available stock when creating or editing today's sale.
 * Editing an existing sale allows reusing up to (currentStock + existingSaleQty) for standard items.
 * Returns null when unlimited (meter items or untracked canteen).
 */
export function computeEffectiveAvailableStock(params: {
  currentStock: number;
  existingSaleQty: number;
  stockMode: StockMode;
  trackStock: boolean;
}): number | null {
  if (!params.trackStock || params.stockMode === 'meter') {
    return null;
  }
  return Math.max(0, round2(params.currentStock + params.existingSaleQty));
}

export function computeSaleTotalsAndSplit(params: {
  lines: readonly Pick<EditableSaleLine, 'quantity' | 'unit_price'>[];
  prevAdjustment: number;
  cash: number;
  online: number;
  other: number;
  tolerance: number;
}): {
  itemsSubtotal: number;
  saleTotal: number;
  paidTotal: number;
  remainingDiff: number;
  isSplitValid: boolean;
} {
  const itemsSubtotal = round2(
    params.lines.reduce((acc, l) => acc + round2(l.quantity * l.unit_price), 0),
  );
  const saleTotal = round2(itemsSubtotal + params.prevAdjustment);
  const paidTotal = sumMoney([params.cash, params.online, params.other]);
  const remainingDiff = round2(saleTotal - paidTotal);
  const isSplitValid = isPaymentSplitValid(
    params.cash,
    params.online,
    params.other,
    saleTotal,
    params.tolerance,
  );

  return {
    itemsSubtotal,
    saleTotal,
    paidTotal,
    remainingDiff,
    isSplitValid,
  };
}
