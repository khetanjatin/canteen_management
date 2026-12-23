import type { Canteen, Category, Item, StockMode, Unit } from '@gla-canteen/shared';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/pagination';
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import { isIsoDate, resolveDateRangeFromPeriod, type WorkspaceClockContext } from './server-time';

export type StockSeverity = 'critical' | 'low' | 'ok' | 'meter';

export interface StockCurrentRow {
  canteen_id: string;
  item_id: string;
  item_name: string;
  item_name_hindi: string | null;
  category_id: string;
  category_name: string;
  stock_mode: StockMode;
  unit_name: string;
  unit_abbreviation: string;
  quantity: number;
  severity: StockSeverity;
  updated_at: string | null;
}

export interface StockHistoryRow {
  canteen_id: string;
  item_id: string;
  item_name: string;
  item_name_hindi: string | null;
  category_name: string;
  stock_mode: StockMode;
  unit_abbreviation: string;
  business_date: string;
  opening_stock: number;
  received_stock: number;
  sold_stock: number;
  adjusted_stock: number;
  closing_stock: number;
  closing_severity: StockSeverity;
  adjustment_description: string;
}

export interface StockWorkspaceFilters {
  tab: 'current' | 'history';
  page: number;
  pageSize: number;
  q: string;
  categoryId: 'all' | string;
  severity: 'all' | 'critical' | 'low' | 'ok';
  historyMode: 'day' | 'range';
  day: string;
  from: string;
  to: string;
}

export interface StockWorkspaceResponse {
  canteen: Canteen;
  canteens: Canteen[];
  clock: WorkspaceClockContext;
  filters: StockWorkspaceFilters;
  categories: Pick<Category, 'id' | 'name' | 'stock_mode'>[];
  units: Pick<Unit, 'id' | 'name' | 'abbreviation'>[];
  currentItems: StockCurrentRow[];
  currentPagination: PaginationMeta;
  historyRows: StockHistoryRow[];
  historyPagination: PaginationMeta;
  summary: {
    trackedItemsCount: number;
    criticalCount: number;
    lowCount: number;
    meterCount: number;
  };
}

export function classifyStockSeverity(
  quantity: number,
  stockMode: StockMode,
  lowThreshold: number,
  criticalThreshold: number,
): StockSeverity {
  if (stockMode === 'meter') {
    return 'meter';
  }
  if (quantity <= criticalThreshold) {
    return 'critical';
  }
  if (quantity <= lowThreshold) {
    return 'low';
  }
  return 'ok';
}

export function parseStockFilters(
  params: { get: (name: string) => string | null },
  clock: WorkspaceClockContext,
): StockWorkspaceFilters {
  const { page, pageSize, q } = parsePaginationParams(params, 15, 50);
  const rawTab = params.get('tab');
  const rawCategory = params.get('categoryId');
  const rawSeverity = params.get('severity');
  const rawHistoryMode = params.get('historyMode');
  const rawDay = params.get('day');
  const range = resolveDateRangeFromPeriod(
    params.get('from') || params.get('to') ? 'custom' : '30d',
    clock.businessDate,
    params.get('from'),
    params.get('to'),
    clock.historyDefaultDays,
  );

  return {
    tab: rawTab === 'history' ? 'history' : 'current',
    page,
    pageSize,
    q,
    categoryId: rawCategory && rawCategory !== 'all' ? rawCategory : 'all',
    severity:
      rawSeverity === 'critical' || rawSeverity === 'low' || rawSeverity === 'ok'
        ? rawSeverity
        : 'all',
    historyMode: rawHistoryMode === 'range' ? 'range' : 'day',
    day: isIsoDate(rawDay) ? rawDay : clock.businessDate,
    from: range.from,
    to: range.to,
  };
}

export async function queryStockWorkspace(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  canteen: Canteen,
  canteens: Canteen[],
  filters: StockWorkspaceFilters,
  clock: WorkspaceClockContext,
): Promise<StockWorkspaceResponse> {
  const [{ data: catRows }, { data: unitRows }, { data: itemRows }] = await Promise.all([
    supabase.from('categories').select('id, name, stock_mode').order('name'),
    supabase.from('units').select('id, name, abbreviation').order('name'),
    supabase.from('items').select('*').eq('is_active', true).order('name'),
  ]);

  const categories = catRows ?? [];
  const units = unitRows ?? [];
  const items = (itemRows ?? []) as Item[];

  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const unitMap = new Map(units.map((u) => [u.id, u]));
  const itemMap = new Map(items.map((i) => [i.id, i]));

  if (!canteen.track_stock) {
    return {
      canteen,
      canteens,
      clock,
      filters,
      categories,
      units,
      currentItems: [],
      currentPagination: buildPaginationMeta(1, filters.pageSize, 0),
      historyRows: [],
      historyPagination: buildPaginationMeta(1, filters.pageSize, 0),
      summary: {
        trackedItemsCount: 0,
        criticalCount: 0,
        lowCount: 0,
        meterCount: 0,
      },
    };
  }

  const { data: stockRows, error: stockError } = await supabase
    .from('stock')
    .select('item_id, quantity, updated_at')
    .eq('canteen_id', canteen.id);

  if (stockError) {
    throw new Error(`Failed loading current stock: ${stockError.message}`);
  }

  const stockMap = new Map(
    (stockRows ?? []).map((row) => [
      row.item_id,
      { quantity: Number(row.quantity), updated_at: row.updated_at },
    ]),
  );

  // Build current stock view across all active items so zero-stock items show critical status and can be adjusted
  const allCurrentRows: StockCurrentRow[] = items.map((item) => {
    const cat = categoryMap.get(item.category_id);
    const unit = unitMap.get(item.unit_id);
    const stockMode: StockMode = cat?.stock_mode ?? 'standard';
    const stockRec = stockMap.get(item.id);
    const quantity = stockRec?.quantity ?? 0;

    return {
      canteen_id: canteen.id,
      item_id: item.id,
      item_name: item.name,
      item_name_hindi: item.name_hindi,
      category_id: item.category_id,
      category_name: cat?.name ?? 'Unknown',
      stock_mode: stockMode,
      unit_name: unit?.name ?? 'Unit',
      unit_abbreviation: unit?.abbreviation ?? '',
      quantity,
      severity: classifyStockSeverity(
        quantity,
        stockMode,
        clock.lowStockThreshold,
        clock.criticalStockThreshold,
      ),
      updated_at: stockRec?.updated_at ?? null,
    };
  });

  const summary = {
    trackedItemsCount: allCurrentRows.length,
    criticalCount: allCurrentRows.filter((r) => r.severity === 'critical').length,
    lowCount: allCurrentRows.filter((r) => r.severity === 'low').length,
    meterCount: allCurrentRows.filter((r) => r.severity === 'meter').length,
  };

  const qLower = filters.q.toLowerCase();
  const filteredCurrent = allCurrentRows.filter((row) => {
    if (filters.categoryId !== 'all' && row.category_id !== filters.categoryId) {
      return false;
    }
    if (filters.severity !== 'all' && row.severity !== filters.severity) {
      return false;
    }
    if (qLower) {
      const hay =
        `${row.item_name} ${row.item_name_hindi ?? ''} ${row.category_name}`.toLowerCase();
      if (!hay.includes(qLower)) {
        return false;
      }
    }
    return true;
  });

  const currentTotal = filteredCurrent.length;
  const currentPagination = buildPaginationMeta(filters.page, filters.pageSize, currentTotal);
  const currentStart = (currentPagination.page - 1) * currentPagination.pageSize;
  const currentItems = filteredCurrent.slice(
    currentStart,
    currentStart + currentPagination.pageSize,
  );

  // Daily stock history query with server-side day/range & search filters
  let historyQuery = supabase
    .from('stock_history')
    .select('*', { count: 'exact' })
    .eq('canteen_id', canteen.id)
    .order('business_date', { ascending: false })
    .order('item_id', { ascending: true });

  if (filters.historyMode === 'day') {
    historyQuery = historyQuery.eq('business_date', filters.day);
  } else {
    historyQuery = historyQuery.gte('business_date', filters.from).lte('business_date', filters.to);
  }

  if (filters.categoryId !== 'all' || qLower) {
    const matchingItemIds = items
      .filter((item) => {
        if (filters.categoryId !== 'all' && item.category_id !== filters.categoryId) {
          return false;
        }
        if (qLower) {
          const hay = `${item.name} ${item.name_hindi ?? ''}`.toLowerCase();
          if (!hay.includes(qLower)) {
            return false;
          }
        }
        return true;
      })
      .map((i) => i.id);

    if (matchingItemIds.length === 0) {
      return {
        canteen,
        canteens,
        clock,
        filters,
        categories,
        units,
        currentItems,
        currentPagination,
        historyRows: [],
        historyPagination: buildPaginationMeta(1, filters.pageSize, 0),
        summary,
      };
    }
    historyQuery = historyQuery.in('item_id', matchingItemIds);
  }

  const fromIdx = (filters.page - 1) * filters.pageSize;
  const toIdx = fromIdx + filters.pageSize - 1;
  const {
    data: rawHistory,
    count: historyCount,
    error: historyError,
  } = await historyQuery.range(fromIdx, toIdx);

  if (historyError) {
    throw new Error(`Failed loading stock history: ${historyError.message}`);
  }

  const historyRows: StockHistoryRow[] = (rawHistory ?? []).map((row) => {
    const item = itemMap.get(row.item_id);
    const cat = item ? categoryMap.get(item.category_id) : undefined;
    const unit = item ? unitMap.get(item.unit_id) : undefined;
    const stockMode: StockMode = cat?.stock_mode ?? 'standard';
    const closing = Number(row.closing_stock);

    return {
      canteen_id: row.canteen_id,
      item_id: row.item_id,
      item_name: item?.name ?? row.item_id,
      item_name_hindi: item?.name_hindi ?? null,
      category_name: cat?.name ?? 'Unknown',
      stock_mode: stockMode,
      unit_abbreviation: unit?.abbreviation ?? '',
      business_date: row.business_date,
      opening_stock: Number(row.opening_stock),
      received_stock: Number(row.received_stock),
      sold_stock: Number(row.sold_stock),
      adjusted_stock: Number(row.adjusted_stock),
      closing_stock: closing,
      closing_severity: classifyStockSeverity(
        closing,
        stockMode,
        clock.lowStockThreshold,
        clock.criticalStockThreshold,
      ),
      adjustment_description: row.adjustment_description,
    };
  });

  return {
    canteen,
    canteens,
    clock,
    filters,
    categories,
    units,
    currentItems,
    currentPagination,
    historyRows,
    historyPagination: buildPaginationMeta(filters.page, filters.pageSize, historyCount ?? 0),
    summary,
  };
}
