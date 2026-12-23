import { round2, type Canteen, type StockMode } from '@gla-canteen/shared';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/pagination';
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  countInclusiveDays,
  resolveDateRangeFromPeriod,
  type DateRangePeriod,
  type WorkspaceClockContext,
} from './server-time';

export type SalesViewMode = 'date_wise' | 'item_wise';
export type SalesVerificationFilter = 'all' | 'verified' | 'unverified';
export type SalesSortBy = 'date' | 'total_amount' | 'cash_amount' | 'online_amount';
export type SortDirection = 'asc' | 'desc';

export interface SaleLineItemView {
  id: string;
  item_id: string;
  item_name: string;
  item_name_hindi: string | null;
  category_name: string;
  stock_mode: StockMode;
  unit_abbreviation: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export interface SaleRecordView {
  id: string;
  canteen_id: string;
  canteen_name: string;
  business_date: string;
  total_amount: number;
  cash_amount: number;
  online_amount: number;
  other_amount: number;
  description: string | null;
  previous_day_adjustment: number;
  previous_day_reason: string | null;
  next_day_adjustment: number;
  next_day_reason: string | null;
  verified_by: string | null;
  verified_by_label: string | null;
  verified_at: string | null;
  created_by_label: string;
  items_subtotal: number;
  items: SaleLineItemView[];
}

export interface SalesItemAggregateRow {
  item_id: string;
  item_name: string;
  item_name_hindi: string | null;
  category_name: string;
  stock_mode: StockMode;
  unit_abbreviation: string;
  total_quantity: number;
  total_revenue: number;
  avg_unit_price: number;
  sale_days_count: number;
}

export interface SalesSummaryMetrics {
  saleCount: number;
  verifiedCount: number;
  unverifiedCount: number;
  activeSaleDays: number;
  calendarDays: number;
  totalSalesAmount: number;
  itemsSubtotal: number;
  totalCash: number;
  totalOnline: number;
  totalOther: number;
  totalPrevAdjustment: number;
  totalNextAdjustment: number;
  avgDailySalesActiveDays: number;
  avgDailySalesCalendarDays: number;
}

export interface SalesWorkspaceFilters {
  period: DateRangePeriod;
  from: string;
  to: string;
  view: SalesViewMode;
  verificationStatus: SalesVerificationFilter;
  q: string;
  sortBy: SalesSortBy;
  sortDir: SortDirection;
  page: number;
  pageSize: number;
}

export interface SalesWorkspaceResponse {
  canteen: Canteen;
  canteens: Canteen[];
  clock: WorkspaceClockContext;
  filters: SalesWorkspaceFilters;
  summary: SalesSummaryMetrics;
  dateWiseSales: SaleRecordView[];
  itemWiseSales: SalesItemAggregateRow[];
  pagination: PaginationMeta;
}

export function computeSalesSummary(
  sales: readonly Pick<
    SaleRecordView,
    | 'business_date'
    | 'total_amount'
    | 'cash_amount'
    | 'online_amount'
    | 'other_amount'
    | 'previous_day_adjustment'
    | 'next_day_adjustment'
    | 'verified_by'
    | 'items_subtotal'
  >[],
  fromDate: string,
  toDate: string,
): SalesSummaryMetrics {
  const activeDates = new Set(sales.map((s) => s.business_date));
  const activeSaleDays = activeDates.size;
  const calendarDays = countInclusiveDays(fromDate, toDate);

  const totalSalesAmount = round2(sales.reduce((acc, s) => acc + s.total_amount, 0));
  const itemsSubtotal = round2(sales.reduce((acc, s) => acc + s.items_subtotal, 0));
  const totalCash = round2(sales.reduce((acc, s) => acc + s.cash_amount, 0));
  const totalOnline = round2(sales.reduce((acc, s) => acc + s.online_amount, 0));
  const totalOther = round2(sales.reduce((acc, s) => acc + s.other_amount, 0));
  const totalPrevAdjustment = round2(sales.reduce((acc, s) => acc + s.previous_day_adjustment, 0));
  const totalNextAdjustment = round2(sales.reduce((acc, s) => acc + s.next_day_adjustment, 0));
  const verifiedCount = sales.filter((s) => Boolean(s.verified_by)).length;

  return {
    saleCount: sales.length,
    verifiedCount,
    unverifiedCount: sales.length - verifiedCount,
    activeSaleDays,
    calendarDays,
    totalSalesAmount,
    itemsSubtotal,
    totalCash,
    totalOnline,
    totalOther,
    totalPrevAdjustment,
    totalNextAdjustment,
    // Avg daily sales computed strictly over days that actually have sales:
    avgDailySalesActiveDays: activeSaleDays > 0 ? round2(totalSalesAmount / activeSaleDays) : 0,
    // Reference calendar-day average across the full selected date range:
    avgDailySalesCalendarDays: calendarDays > 0 ? round2(totalSalesAmount / calendarDays) : 0,
  };
}

export function parseSalesFilters(
  params: { get: (name: string) => string | null },
  clock: WorkspaceClockContext,
): SalesWorkspaceFilters {
  const { page, pageSize, q } = parsePaginationParams(params, 15, 50);
  const range = resolveDateRangeFromPeriod(
    params.get('period'),
    clock.businessDate,
    params.get('from'),
    params.get('to'),
    clock.historyDefaultDays,
  );

  const rawView = params.get('view');
  const view: SalesViewMode = rawView === 'item_wise' ? 'item_wise' : 'date_wise';

  const rawVer = params.get('verificationStatus');
  const verificationStatus: SalesVerificationFilter =
    rawVer === 'verified' || rawVer === 'unverified' ? rawVer : 'all';

  const rawSortBy = params.get('sortBy');
  const sortBy: SalesSortBy =
    rawSortBy === 'total_amount' || rawSortBy === 'cash_amount' || rawSortBy === 'online_amount'
      ? rawSortBy
      : 'date';
  const sortDir: SortDirection = params.get('sortDir') === 'asc' ? 'asc' : 'desc';

  return {
    period: range.period,
    from: range.from,
    to: range.to,
    view,
    verificationStatus,
    q,
    sortBy,
    sortDir,
    page,
    pageSize,
  };
}

export async function loadFilteredSalesDataset(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  canteen: Canteen,
  filters: SalesWorkspaceFilters,
): Promise<{
  filteredSales: SaleRecordView[];
  itemWiseAggregates: SalesItemAggregateRow[];
  summary: SalesSummaryMetrics;
}> {
  const [{ data: itemsRows }, { data: catsRows }, { data: unitsRows }, { data: profilesRows }] =
    await Promise.all([
      supabase.from('items').select('id, name, name_hindi, category_id, unit_id'),
      supabase.from('categories').select('id, name, stock_mode'),
      supabase.from('units').select('id, abbreviation'),
      supabase.from('profiles').select('id, username, name'),
    ]);

  const itemMap = new Map((itemsRows ?? []).map((i) => [i.id, i]));
  const catMap = new Map((catsRows ?? []).map((c) => [c.id, c]));
  const unitMap = new Map((unitsRows ?? []).map((u) => [u.id, u.abbreviation]));
  const profileMap = new Map((profilesRows ?? []).map((p) => [p.id, `${p.name} (@${p.username})`]));

  let salesQuery = supabase
    .from('sales')
    .select('*')
    .eq('canteen_id', canteen.id)
    .gte('business_date', filters.from)
    .lte('business_date', filters.to);

  if (filters.verificationStatus === 'verified') {
    salesQuery = salesQuery.not('verified_by', 'is', null);
  } else if (filters.verificationStatus === 'unverified') {
    salesQuery = salesQuery.is('verified_by', null);
  }

  const { data: rawSales, error: salesError } = await salesQuery;
  if (salesError) {
    throw new Error(`Failed loading sales: ${salesError.message}`);
  }

  const saleIds = (rawSales ?? []).map((s) => s.id);
  const itemsBySaleId = new Map<string, SaleLineItemView[]>();

  if (saleIds.length > 0) {
    const { data: rawSaleItems, error: itemsErr } = await supabase
      .from('sale_items')
      .select('*')
      .in('sale_id', saleIds)
      .order('id', { ascending: true });

    if (itemsErr) {
      throw new Error(`Failed loading sale items: ${itemsErr.message}`);
    }

    for (const si of rawSaleItems ?? []) {
      const item = itemMap.get(si.item_id);
      const cat = item ? catMap.get(item.category_id) : undefined;
      const unitAbbr = item ? (unitMap.get(item.unit_id) ?? '') : '';
      const qty = Number(si.quantity);
      const price = Number(si.unit_price);
      const lineTotal = round2(Number(si.total_price ?? qty * price));

      const viewLine: SaleLineItemView = {
        id: si.id,
        item_id: si.item_id,
        item_name: item?.name ?? si.item_id,
        item_name_hindi: item?.name_hindi ?? null,
        category_name: cat?.name ?? 'Unknown',
        stock_mode: cat?.stock_mode ?? 'standard',
        unit_abbreviation: unitAbbr,
        quantity: qty,
        unit_price: price,
        total_price: lineTotal,
      };

      const existing = itemsBySaleId.get(si.sale_id) ?? [];
      existing.push(viewLine);
      itemsBySaleId.set(si.sale_id, existing);
    }
  }

  const qLower = filters.q.toLowerCase();

  const mappedSales: SaleRecordView[] = (rawSales ?? [])
    .map((s) => {
      const lines = itemsBySaleId.get(s.id) ?? [];
      return {
        id: s.id,
        canteen_id: s.canteen_id,
        canteen_name: canteen.name,
        business_date: s.business_date,
        total_amount: Number(s.total_amount),
        cash_amount: Number(s.cash_amount),
        online_amount: Number(s.online_amount),
        other_amount: Number(s.other_amount),
        description: s.description,
        previous_day_adjustment: Number(s.previous_day_adjustment),
        previous_day_reason: s.previous_day_reason,
        next_day_adjustment: Number(s.next_day_adjustment),
        next_day_reason: s.next_day_reason,
        verified_by: s.verified_by,
        verified_by_label: s.verified_by ? (profileMap.get(s.verified_by) ?? s.verified_by) : null,
        verified_at: s.verified_at,
        created_by_label: profileMap.get(s.created_by) ?? s.created_by,
        items_subtotal: round2(lines.reduce((acc, l) => acc + l.total_price, 0)),
        items: lines,
      };
    })
    .filter((sale) => {
      if (!qLower) return true;
      const hay = [
        sale.business_date,
        sale.description ?? '',
        sale.previous_day_reason ?? '',
        sale.next_day_reason ?? '',
        sale.verified_by_label ?? '',
        ...sale.items.map((i) => `${i.item_name} ${i.item_name_hindi ?? ''} ${i.category_name}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(qLower);
    });

  mappedSales.sort((a, b) => {
    const dir = filters.sortDir === 'asc' ? 1 : -1;
    switch (filters.sortBy) {
      case 'total_amount':
        return (a.total_amount - b.total_amount) * dir;
      case 'cash_amount':
        return (a.cash_amount - b.cash_amount) * dir;
      case 'online_amount':
        return (a.online_amount - b.online_amount) * dir;
      case 'date':
      default:
        return a.business_date.localeCompare(b.business_date) * dir;
    }
  });

  // Aggregate item-wise summary across filtered sales
  const itemAggMap = new Map<
    string,
    {
      row: Omit<SalesItemAggregateRow, 'avg_unit_price' | 'sale_days_count'>;
      dates: Set<string>;
    }
  >();

  for (const sale of mappedSales) {
    for (const line of sale.items) {
      if (qLower) {
        const lineHay =
          `${line.item_name} ${line.item_name_hindi ?? ''} ${line.category_name}`.toLowerCase();
        const saleMatchesMeta =
          sale.business_date.includes(qLower) ||
          (sale.description ?? '').toLowerCase().includes(qLower);
        if (!saleMatchesMeta && !lineHay.includes(qLower)) {
          continue;
        }
      }

      const existing = itemAggMap.get(line.item_id);
      if (existing) {
        existing.row.total_quantity = round2(existing.row.total_quantity + line.quantity);
        existing.row.total_revenue = round2(existing.row.total_revenue + line.total_price);
        existing.dates.add(sale.business_date);
      } else {
        itemAggMap.set(line.item_id, {
          row: {
            item_id: line.item_id,
            item_name: line.item_name,
            item_name_hindi: line.item_name_hindi,
            category_name: line.category_name,
            stock_mode: line.stock_mode,
            unit_abbreviation: line.unit_abbreviation,
            total_quantity: line.quantity,
            total_revenue: line.total_price,
          },
          dates: new Set([sale.business_date]),
        });
      }
    }
  }

  const itemWiseAggregates: SalesItemAggregateRow[] = Array.from(itemAggMap.values())
    .map(({ row, dates }) => ({
      ...row,
      avg_unit_price: row.total_quantity > 0 ? round2(row.total_revenue / row.total_quantity) : 0,
      sale_days_count: dates.size,
    }))
    .sort((a, b) => b.total_revenue - a.total_revenue);

  const summary = computeSalesSummary(mappedSales, filters.from, filters.to);

  return {
    filteredSales: mappedSales,
    itemWiseAggregates,
    summary,
  };
}

export async function querySalesWorkspace(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  canteen: Canteen,
  canteens: Canteen[],
  filters: SalesWorkspaceFilters,
  clock: WorkspaceClockContext,
): Promise<SalesWorkspaceResponse> {
  const { filteredSales, itemWiseAggregates, summary } = await loadFilteredSalesDataset(
    supabase,
    canteen,
    filters,
  );

  const totalCount =
    filters.view === 'item_wise' ? itemWiseAggregates.length : filteredSales.length;
  const pagination = buildPaginationMeta(filters.page, filters.pageSize, totalCount);
  const start = (pagination.page - 1) * pagination.pageSize;

  return {
    canteen,
    canteens,
    clock,
    filters,
    summary,
    dateWiseSales:
      filters.view === 'date_wise' ? filteredSales.slice(start, start + pagination.pageSize) : [],
    itemWiseSales:
      filters.view === 'item_wise'
        ? itemWiseAggregates.slice(start, start + pagination.pageSize)
        : [],
    pagination,
  };
}
