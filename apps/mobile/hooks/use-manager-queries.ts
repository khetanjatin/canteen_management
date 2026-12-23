import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CreateOrUpdateSaleRpcSchema,
  CreateSupplyRpcSchema,
  type Canteen,
  type CreateOrUpdateSaleRpcInput,
  type CreateSupplyRpcInput,
  type SaleItem,
  type SaleWithItems,
  type Stock,
  type StockHistory,
} from '@gla-canteen/shared';
import {
  buildCatalogItemViews,
  groupSupplyRowsIntoBatches,
  shiftIsoDate,
  type CatalogItemView,
  type ManagerSaleView,
  type ManagerSupplyView,
  type OperationalThresholds,
} from '@/lib/manager-helpers';
import { mobileQueryKeys } from '@/lib/query-client';
import { getMobileSupabaseClient } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

async function fetchActorLabelMap(
  ids: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const uniqueIds = Array.from(new Set(ids.filter((x): x is string => Boolean(x))));
  if (uniqueIds.length === 0) return new Map();
  const supabase = getMobileSupabaseClient();
  const { data, error } = await supabase.rpc('get_profile_labels', { p_ids: uniqueIds });
  if (error || !data) return new Map();
  return new Map(data.map((p) => [p.id, `${p.name} (@${p.username})`]));
}

export const managerQueryKeys = {
  thresholds: ['manager', 'thresholds'] as const,
  catalog: ['manager', 'catalog'] as const,
  stock: (canteenId: string) => ['manager', 'stock', canteenId] as const,
  stockHistory: (canteenId: string, date: string) =>
    ['manager', 'stock-history', canteenId, date] as const,
  itemMonthlySupplies: (canteenId: string, itemId: string, monthYm: string) =>
    ['manager', 'item-monthly-supplies', canteenId, itemId, monthYm] as const,
  supplies: (canteenId: string, fromDate: string) =>
    ['manager', 'supplies', canteenId, fromDate] as const,
  sales: (canteenId: string, fromDate: string) =>
    ['manager', 'sales', canteenId, fromDate] as const,
};

export function useOperationalThresholdsQuery() {
  const { status } = useAuth();
  return useQuery({
    queryKey: managerQueryKeys.thresholds,
    enabled: status === 'authenticated',
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<OperationalThresholds> => {
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('get_operational_thresholds');
      if (error) throw error;
      return data as unknown as OperationalThresholds;
    },
  });
}

export function useCatalogLookupQuery() {
  const { status } = useAuth();
  return useQuery({
    queryKey: managerQueryKeys.catalog,
    enabled: status === 'authenticated',
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<CatalogItemView[]> => {
      const supabase = getMobileSupabaseClient();
      const [itemsRes, catRes, unitRes] = await Promise.all([
        supabase.from('items').select('*').eq('is_active', true).order('name'),
        supabase.from('categories').select('*').order('name'),
        supabase.from('units').select('*').order('name'),
      ]);
      if (itemsRes.error) throw itemsRes.error;
      if (catRes.error) throw catRes.error;
      if (unitRes.error) throw unitRes.error;
      return buildCatalogItemViews(itemsRes.data ?? [], catRes.data ?? [], unitRes.data ?? []);
    },
  });
}

export function useCanteenStockQuery(canteenId: string | null | undefined) {
  const { status } = useAuth();
  return useQuery({
    queryKey: managerQueryKeys.stock(canteenId ?? ''),
    enabled: status === 'authenticated' && Boolean(canteenId),
    staleTime: 20_000,
    queryFn: async (): Promise<Stock[]> => {
      if (!canteenId) return [];
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.from('stock').select('*').eq('canteen_id', canteenId);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useStockHistoryByDateQuery(
  canteenId: string | null | undefined,
  businessDate: string,
) {
  const { status } = useAuth();
  return useQuery({
    queryKey: managerQueryKeys.stockHistory(canteenId ?? '', businessDate),
    enabled: status === 'authenticated' && Boolean(canteenId) && Boolean(businessDate),
    staleTime: 30_000,
    queryFn: async (): Promise<StockHistory[]> => {
      if (!canteenId) return [];
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase
        .from('stock_history')
        .select('*')
        .eq('canteen_id', canteenId)
        .eq('business_date', businessDate);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export interface ItemMonthlySupplyEntry {
  id: string;
  business_date: string;
  from_canteen_name: string;
  to_canteen_name: string;
  direction: 'inbound' | 'outbound';
  quantity: number;
  unit_price: number;
  is_reversal: boolean;
}

export function useItemMonthlySuppliesQuery(params: {
  canteenId: string | null | undefined;
  itemId: string | null;
  monthYm: string;
  canteens: readonly Canteen[];
}) {
  const { status } = useAuth();
  return useQuery({
    queryKey: managerQueryKeys.itemMonthlySupplies(
      params.canteenId ?? '',
      params.itemId ?? '',
      params.monthYm,
    ),
    enabled: status === 'authenticated' && Boolean(params.canteenId) && Boolean(params.itemId),
    queryFn: async (): Promise<ItemMonthlySupplyEntry[]> => {
      if (!params.canteenId || !params.itemId) return [];
      const [y = 2026, m = 1] = params.monthYm.split('-').map(Number);
      const start = `${params.monthYm}-01`;
      const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      const canteenNames = new Map(params.canteens.map((c) => [c.id, c.name]));

      const supabase = getMobileSupabaseClient();
      const { data: supRows, error: supErr } = await supabase
        .from('supplies')
        .select('id, business_date, from_canteen_id, to_canteen_id')
        .or(`to_canteen_id.eq.${params.canteenId},from_canteen_id.eq.${params.canteenId}`)
        .gte('business_date', start)
        .lte('business_date', end)
        .order('business_date', { ascending: false });
      if (supErr) throw supErr;
      if (!supRows || supRows.length === 0) return [];

      const supMap = new Map(supRows.map((s) => [s.id, s]));
      const { data: itemRows, error: siErr } = await supabase
        .from('supply_items')
        .select('id, supply_id, quantity, unit_price, reversed_item_id')
        .eq('item_id', params.itemId)
        .in(
          'supply_id',
          supRows.map((s) => s.id),
        )
        .order('created_at', { ascending: false });
      if (siErr) throw siErr;

      return (itemRows ?? []).map((row) => {
        const sup = supMap.get(row.supply_id);
        const dir = sup?.to_canteen_id === params.canteenId ? 'inbound' : 'outbound';
        return {
          id: row.id,
          business_date: sup?.business_date ?? '',
          from_canteen_name: canteenNames.get(sup?.from_canteen_id ?? '') ?? 'Unknown',
          to_canteen_name: canteenNames.get(sup?.to_canteen_id ?? '') ?? 'Unknown',
          direction: dir,
          quantity: Number(row.quantity),
          unit_price: Number(row.unit_price),
          is_reversal: Boolean(row.reversed_item_id) || Number(row.quantity) < 0,
        };
      });
    },
  });
}

export function useManagerSuppliesQuery(params: {
  canteenId: string | null | undefined;
  todayBusinessDate: string;
  canteens: readonly Canteen[];
  catalog: readonly CatalogItemView[];
}) {
  const { status } = useAuth();
  const fromDate = shiftIsoDate(params.todayBusinessDate, -30);

  return useQuery({
    queryKey: managerQueryKeys.supplies(params.canteenId ?? '', fromDate),
    enabled: status === 'authenticated' && Boolean(params.canteenId),
    staleTime: 20_000,
    queryFn: async (): Promise<ManagerSupplyView[]> => {
      if (!params.canteenId) return [];
      const supabase = getMobileSupabaseClient();
      const { data: supRows, error: supErr } = await supabase
        .from('supplies')
        .select('*')
        .or(`to_canteen_id.eq.${params.canteenId},from_canteen_id.eq.${params.canteenId}`)
        .gte('business_date', fromDate)
        .order('business_date', { ascending: false })
        .limit(60);
      if (supErr) throw supErr;
      if (!supRows || supRows.length === 0) return [];

      const { data: lineRows, error: lineErr } = await supabase
        .from('supply_items')
        .select('*')
        .in(
          'supply_id',
          supRows.map((s) => s.id),
        )
        .order('created_at', { ascending: true });
      if (lineErr) throw lineErr;

      const actorMap = await fetchActorLabelMap([
        ...supRows.map((s) => s.created_by),
        ...(lineRows ?? []).map((l) => l.created_by),
      ]);

      return groupSupplyRowsIntoBatches({
        canteenId: params.canteenId,
        supplies: supRows,
        supplyItems: lineRows ?? [],
        canteens: params.canteens,
        catalog: params.catalog,
        actorLabels: actorMap,
      });
    },
  });
}

export function useManagerSalesQuery(
  canteenId: string | null | undefined,
  todayBusinessDate: string,
) {
  const { status } = useAuth();
  const fromDate = shiftIsoDate(todayBusinessDate, -30);

  return useQuery({
    queryKey: managerQueryKeys.sales(canteenId ?? '', fromDate),
    enabled: status === 'authenticated' && Boolean(canteenId),
    staleTime: 20_000,
    queryFn: async (): Promise<ManagerSaleView[]> => {
      if (!canteenId) return [];
      const supabase = getMobileSupabaseClient();
      const { data: salesRows, error: salesErr } = await supabase
        .from('sales')
        .select('*')
        .eq('canteen_id', canteenId)
        .gte('business_date', fromDate)
        .order('business_date', { ascending: false });
      if (salesErr) throw salesErr;
      if (!salesRows || salesRows.length === 0) return [];

      const [{ data: itemRows, error: itemErr }, actorMap] = await Promise.all([
        supabase
          .from('sale_items')
          .select('*')
          .in(
            'sale_id',
            salesRows.map((s) => s.id),
          )
          .order('id', { ascending: true }),
        fetchActorLabelMap([
          ...salesRows.map((s) => s.created_by),
          ...salesRows.map((s) => s.verified_by),
        ]),
      ]);
      if (itemErr) throw itemErr;

      const bySale = new Map<string, SaleItem[]>();
      for (const si of itemRows ?? []) {
        const arr = bySale.get(si.sale_id) ?? [];
        arr.push(si);
        bySale.set(si.sale_id, arr);
      }

      return salesRows.map((s) => ({
        ...s,
        created_by_label: actorMap.get(s.created_by) ?? s.created_by.slice(0, 8),
        verified_by_label: s.verified_by
          ? (actorMap.get(s.verified_by) ?? s.verified_by.slice(0, 8))
          : null,
        items: bySale.get(s.id) ?? [],
      }));
    },
  });
}

export function useCreateSupplyMutation(canteenId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateSupplyRpcInput) => {
      const parsed = CreateSupplyRpcSchema.parse(input);
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('create_supply', {
        p_from: parsed.p_from,
        p_to: parsed.p_to,
        p_items: parsed.p_items,
      });
      if (error) throw new Error(error.message);
      return data;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['manager', 'supplies', canteenId] }),
        qc.invalidateQueries({ queryKey: managerQueryKeys.stock(canteenId) }),
        qc.invalidateQueries({ queryKey: ['manager', 'stock-history', canteenId] }),
        qc.invalidateQueries({ queryKey: mobileQueryKeys.canteen(canteenId) }),
      ]);
    },
  });
}

export function useSaveSaleMutation(canteenId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateOrUpdateSaleRpcInput) => {
      const parsed = CreateOrUpdateSaleRpcSchema.parse(input);
      const supabase = getMobileSupabaseClient();
      const { data, error } = await supabase.rpc('create_or_update_sale', {
        p_canteen_id: parsed.p_canteen_id,
        p_items: parsed.p_items,
        p_cash: parsed.p_cash,
        p_online: parsed.p_online,
        p_other: parsed.p_other,
        p_description: parsed.p_description ?? undefined,
        p_prev_adjustment: parsed.p_prev_adjustment ?? undefined,
        p_prev_reason: parsed.p_prev_reason ?? undefined,
      });
      if (error) throw new Error(error.message);
      return data as unknown as SaleWithItems;
    },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['manager', 'sales', canteenId] }),
        qc.invalidateQueries({ queryKey: managerQueryKeys.stock(canteenId) }),
        qc.invalidateQueries({ queryKey: ['manager', 'stock-history', canteenId] }),
        qc.invalidateQueries({ queryKey: mobileQueryKeys.canteen(canteenId) }),
      ]);
    },
  });
}
