import { round2, type Canteen, type Item, type Unit } from '@gla-canteen/shared';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/pagination';
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  resolveDateRangeFromPeriod,
  type DateRangePeriod,
  type WorkspaceClockContext,
} from './server-time';

export type SuppliesDirection = 'inbound' | 'outbound' | 'all';
export type SuppliesSortBy = 'date' | 'total_amount' | 'net_quantity' | 'item_count';
export type SortDirection = 'asc' | 'desc';

export interface SupplyLineDetail {
  id: string;
  item_id: string;
  item_name: string;
  item_name_hindi: string | null;
  unit_abbreviation: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  reversed_item_id: string | null;
}

export interface SupplySummaryRow {
  id: string;
  supply_id: string;
  batch_id: string;
  business_date: string;
  from_canteen_id: string;
  from_canteen_name: string;
  to_canteen_id: string;
  to_canteen_name: string;
  direction_label: 'Inbound' | 'Outbound';
  item_count: number;
  net_quantity: number;
  total_amount: number;
  correction_count: number;
  created_by_label: string;
  created_at: string;
  lines: SupplyLineDetail[];
}

export interface SupplyMonthlyDrillRow {
  month: string; // YYYY-MM
  supplied_qty: number;
  correction_qty: number;
  net_qty: number;
  total_value: number;
  supply_count: number;
}

export interface SupplyDrillDayLine {
  id: string;
  business_date: string;
  from_canteen_name: string;
  to_canteen_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  is_reversal: boolean;
}

export interface SuppliesWorkspaceFilters {
  period: DateRangePeriod;
  from: string;
  to: string;
  direction: SuppliesDirection;
  itemId: 'all' | string;
  q: string;
  sortBy: SuppliesSortBy;
  sortDir: SortDirection;
  page: number;
  pageSize: number;
  drillItemId: string | null;
  drillMonth: string; // YYYY-MM
}

export interface SuppliesWorkspaceResponse {
  canteen: Canteen;
  canteens: Canteen[];
  clock: WorkspaceClockContext;
  filters: SuppliesWorkspaceFilters;
  itemsCatalog: Pick<Item, 'id' | 'name' | 'name_hindi'>[];
  supplies: SupplySummaryRow[];
  pagination: PaginationMeta;
  summary: {
    supplyCount: number;
    totalNetQuantity: number;
    totalValue: number;
    correctionEntries: number;
  };
  drillDown: {
    item: Pick<Item, 'id' | 'name' | 'name_hindi'> | null;
    month: string;
    monthly: SupplyMonthlyDrillRow[];
    monthLines: SupplyDrillDayLine[];
  };
}

const MONTH_RE = /^\d{4}-\d{2}$/;

export function parseSuppliesFilters(
  params: { get: (name: string) => string | null },
  clock: WorkspaceClockContext,
  canteenType: 'main' | 'sub',
): SuppliesWorkspaceFilters {
  const { page, pageSize, q } = parsePaginationParams(params, 10, 50);
  const range = resolveDateRangeFromPeriod(
    params.get('period'),
    clock.businessDate,
    params.get('from'),
    params.get('to'),
    clock.historyDefaultDays,
  );

  const rawDir = params.get('direction');
  const defaultDir: SuppliesDirection = canteenType === 'main' ? 'outbound' : 'inbound';
  const direction: SuppliesDirection =
    rawDir === 'inbound' || rawDir === 'outbound' || rawDir === 'all' ? rawDir : defaultDir;

  const rawSortBy = params.get('sortBy');
  const sortBy: SuppliesSortBy =
    rawSortBy === 'total_amount' || rawSortBy === 'net_quantity' || rawSortBy === 'item_count'
      ? rawSortBy
      : 'date';
  const sortDir: SortDirection = params.get('sortDir') === 'asc' ? 'asc' : 'desc';

  const rawItemId = params.get('itemId');
  const itemId = rawItemId && rawItemId !== 'all' ? rawItemId : 'all';

  const rawDrillItemId = params.get('drillItemId');
  const drillItemId =
    rawDrillItemId && rawDrillItemId !== 'none' ? rawDrillItemId : itemId !== 'all' ? itemId : null;

  const rawDrillMonth = params.get('drillMonth');
  const drillMonth =
    rawDrillMonth && MONTH_RE.test(rawDrillMonth) ? rawDrillMonth : clock.businessDate.slice(0, 7);

  return {
    period: range.period,
    from: range.from,
    to: range.to,
    direction,
    itemId,
    q,
    sortBy,
    sortDir,
    page,
    pageSize,
    drillItemId,
    drillMonth,
  };
}

export async function querySuppliesWorkspace(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  canteen: Canteen,
  canteens: Canteen[],
  filters: SuppliesWorkspaceFilters,
  clock: WorkspaceClockContext,
): Promise<SuppliesWorkspaceResponse> {
  const [{ data: itemsRows }, { data: unitsRows }, { data: profileRows }] = await Promise.all([
    supabase.from('items').select('id, name, name_hindi, unit_id').order('name'),
    supabase.from('units').select('id, abbreviation'),
    supabase.from('profiles').select('id, username, name'),
  ]);

  const itemsList = itemsRows ?? [];
  const itemMap = new Map(itemsList.map((i) => [i.id, i]));
  const unitMap = new Map(
    (unitsRows ?? []).map((u: Pick<Unit, 'id' | 'abbreviation'>) => [u.id, u.abbreviation]),
  );
  const canteenMap = new Map(canteens.map((c) => [c.id, c.name]));
  const profileMap = new Map((profileRows ?? []).map((p) => [p.id, `${p.name} (@${p.username})`]));

  let suppliesQuery = supabase
    .from('supplies')
    .select('*')
    .gte('business_date', filters.from)
    .lte('business_date', filters.to);

  if (filters.direction === 'inbound') {
    suppliesQuery = suppliesQuery.eq('to_canteen_id', canteen.id);
  } else if (filters.direction === 'outbound') {
    suppliesQuery = suppliesQuery.eq('from_canteen_id', canteen.id);
  } else {
    suppliesQuery = suppliesQuery.or(
      `to_canteen_id.eq.${canteen.id},from_canteen_id.eq.${canteen.id}`,
    );
  }

  const { data: rawSupplies, error: supErr } = await suppliesQuery;
  if (supErr) {
    throw new Error(`Failed loading supplies: ${supErr.message}`);
  }

  const supplyIds = (rawSupplies ?? []).map((s) => s.id);
  const supplyById = new Map((rawSupplies ?? []).map((s) => [s.id, s]));
  const batchGroups = new Map<
    string,
    {
      supply: NonNullable<typeof rawSupplies>[number];
      batchId: string;
      createdBy: string;
      createdAt: string;
      lines: SupplyLineDetail[];
    }
  >();

  if (supplyIds.length > 0) {
    const { data: rawLines, error: linesErr } = await supabase
      .from('supply_items')
      .select('*')
      .in('supply_id', supplyIds)
      .order('created_at', { ascending: true });

    if (linesErr) {
      throw new Error(`Failed loading supply items: ${linesErr.message}`);
    }

    for (const line of rawLines ?? []) {
      const sup = supplyById.get(line.supply_id);
      if (!sup) continue;

      const item = itemMap.get(line.item_id);
      const qty = Number(line.quantity);
      const price = Number(line.unit_price);
      const batchId = line.batch_id ?? `${line.created_by}::${line.created_at}`;
      const key = `${sup.id}::${batchId}`;

      const detail: SupplyLineDetail = {
        id: line.id,
        item_id: line.item_id,
        item_name: item?.name ?? line.item_id,
        item_name_hindi: item?.name_hindi ?? null,
        unit_abbreviation: item ? (unitMap.get(item.unit_id) ?? '') : '',
        quantity: qty,
        unit_price: price,
        line_total: round2(qty * price),
        reversed_item_id: line.reversed_item_id,
      };

      const group = batchGroups.get(key) ?? {
        supply: sup,
        batchId,
        createdBy: line.created_by,
        createdAt: line.created_at,
        lines: [],
      };
      group.lines.push(detail);
      if (line.created_at < group.createdAt) {
        group.createdAt = line.created_at;
      }
      batchGroups.set(key, group);
    }
  }

  const qLower = filters.q.toLowerCase();
  const builtSupplies: SupplySummaryRow[] = Array.from(batchGroups.entries())
    .map(([key, group]) => {
      const { supply: sup, batchId, createdBy, createdAt, lines } = group;
      const fromName = canteenMap.get(sup.from_canteen_id) ?? sup.from_canteen_id;
      const toName = canteenMap.get(sup.to_canteen_id) ?? sup.to_canteen_id;
      const netQty = round2(lines.reduce((acc, l) => acc + l.quantity, 0));
      const totalAmt = round2(lines.reduce((acc, l) => acc + l.line_total, 0));
      const corrCount = lines.filter((l) => l.quantity < 0 || Boolean(l.reversed_item_id)).length;
      const batchCreatorLabel = profileMap.get(createdBy) ?? createdBy;

      return {
        id: key,
        supply_id: sup.id,
        batch_id: batchId,
        business_date: sup.business_date,
        from_canteen_id: sup.from_canteen_id,
        from_canteen_name: fromName,
        to_canteen_id: sup.to_canteen_id,
        to_canteen_name: toName,
        direction_label:
          sup.to_canteen_id === canteen.id ? ('Inbound' as const) : ('Outbound' as const),
        item_count: lines.length,
        net_quantity: netQty,
        total_amount: totalAmt,
        correction_count: corrCount,
        created_by_label: batchCreatorLabel,
        created_at: createdAt,
        lines,
      };
    })
    .filter((row) => {
      if (filters.itemId !== 'all' && !row.lines.some((l) => l.item_id === filters.itemId)) {
        return false;
      }
      if (qLower) {
        const hay = [
          row.from_canteen_name,
          row.to_canteen_name,
          row.created_by_label,
          ...row.lines.map((l) => `${l.item_name} ${l.item_name_hindi ?? ''}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(qLower)) {
          return false;
        }
      }
      return true;
    });

  builtSupplies.sort((a, b) => {
    const dir = filters.sortDir === 'asc' ? 1 : -1;
    switch (filters.sortBy) {
      case 'total_amount':
        return (a.total_amount - b.total_amount) * dir;
      case 'net_quantity':
        return (a.net_quantity - b.net_quantity) * dir;
      case 'item_count':
        return (a.item_count - b.item_count) * dir;
      case 'date':
      default: {
        const byDate = a.business_date.localeCompare(b.business_date) * dir;
        if (byDate !== 0) return byDate;
        return a.created_at.localeCompare(b.created_at) * dir;
      }
    }
  });

  const summary = {
    supplyCount: builtSupplies.length,
    totalNetQuantity: round2(builtSupplies.reduce((acc, s) => acc + s.net_quantity, 0)),
    totalValue: round2(builtSupplies.reduce((acc, s) => acc + s.total_amount, 0)),
    correctionEntries: builtSupplies.reduce((acc, s) => acc + s.correction_count, 0),
  };

  const pagination = buildPaginationMeta(filters.page, filters.pageSize, builtSupplies.length);
  const startIdx = (pagination.page - 1) * pagination.pageSize;
  const pagedSupplies = builtSupplies.slice(startIdx, startIdx + pagination.pageSize);

  // Item monthly drill-down (spans all dates for that item & canteen/direction)
  const effectiveDrillItemId = filters.drillItemId ?? itemsList[0]?.id ?? null;
  const drillItemMeta = effectiveDrillItemId ? (itemMap.get(effectiveDrillItemId) ?? null) : null;
  const monthlyMap = new Map<
    string,
    {
      supplied_qty: number;
      correction_qty: number;
      net_qty: number;
      total_value: number;
      supplyIds: Set<string>;
    }
  >();
  const monthLines: SupplyDrillDayLine[] = [];

  if (effectiveDrillItemId) {
    let allCanteenSuppliesQuery = supabase.from('supplies').select('*');
    if (filters.direction === 'inbound') {
      allCanteenSuppliesQuery = allCanteenSuppliesQuery.eq('to_canteen_id', canteen.id);
    } else if (filters.direction === 'outbound') {
      allCanteenSuppliesQuery = allCanteenSuppliesQuery.eq('from_canteen_id', canteen.id);
    } else {
      allCanteenSuppliesQuery = allCanteenSuppliesQuery.or(
        `to_canteen_id.eq.${canteen.id},from_canteen_id.eq.${canteen.id}`,
      );
    }

    const { data: allCanteenSupplies } = await allCanteenSuppliesQuery.order('business_date', {
      ascending: false,
    });
    const supplyById = new Map((allCanteenSupplies ?? []).map((s) => [s.id, s]));
    const allSupplyIds = (allCanteenSupplies ?? []).map((s) => s.id);

    if (allSupplyIds.length > 0) {
      const { data: drillRawLines } = await supabase
        .from('supply_items')
        .select('*')
        .in('supply_id', allSupplyIds)
        .eq('item_id', effectiveDrillItemId)
        .order('created_at', { ascending: false });

      for (const line of drillRawLines ?? []) {
        const parent = supplyById.get(line.supply_id);
        if (!parent) continue;

        const monthKey = parent.business_date.slice(0, 7);
        const qty = Number(line.quantity);
        const price = Number(line.unit_price);
        const val = round2(qty * price);

        const bucket = monthlyMap.get(monthKey) ?? {
          supplied_qty: 0,
          correction_qty: 0,
          net_qty: 0,
          total_value: 0,
          supplyIds: new Set<string>(),
        };

        if (qty > 0 && !line.reversed_item_id) {
          bucket.supplied_qty = round2(bucket.supplied_qty + qty);
        } else {
          bucket.correction_qty = round2(bucket.correction_qty + qty);
        }
        bucket.net_qty = round2(bucket.net_qty + qty);
        bucket.total_value = round2(bucket.total_value + val);
        bucket.supplyIds.add(parent.id);
        monthlyMap.set(monthKey, bucket);

        if (monthKey === filters.drillMonth) {
          monthLines.push({
            id: line.id,
            business_date: parent.business_date,
            from_canteen_name: canteenMap.get(parent.from_canteen_id) ?? parent.from_canteen_id,
            to_canteen_name: canteenMap.get(parent.to_canteen_id) ?? parent.to_canteen_id,
            quantity: qty,
            unit_price: price,
            line_total: val,
            is_reversal: Boolean(line.reversed_item_id) || qty < 0,
          });
        }
      }
    }
  }

  const monthly: SupplyMonthlyDrillRow[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, agg]) => ({
      month,
      supplied_qty: agg.supplied_qty,
      correction_qty: agg.correction_qty,
      net_qty: agg.net_qty,
      total_value: agg.total_value,
      supply_count: agg.supplyIds.size,
    }));

  return {
    canteen,
    canteens,
    clock,
    filters,
    itemsCatalog: itemsList.map((i) => ({ id: i.id, name: i.name, name_hindi: i.name_hindi })),
    supplies: pagedSupplies,
    pagination,
    summary,
    drillDown: {
      item: drillItemMeta
        ? {
            id: drillItemMeta.id,
            name: drillItemMeta.name,
            name_hindi: drillItemMeta.name_hindi,
          }
        : null,
      month: filters.drillMonth,
      monthly,
      monthLines,
    },
  };
}
