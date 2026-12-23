import type { Category, Item, StockMode, Unit } from '@gla-canteen/shared';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/pagination';
import type { createSupabaseServerClient } from '@/lib/supabase/server';

export type CatalogTab = 'items' | 'categories' | 'units';

export interface CatalogItemRow extends Item {
  category_name: string;
  category_stock_mode: StockMode;
  unit_name: string;
  unit_abbreviation: string;
}

export interface CatalogItemsFilterState {
  page: number;
  pageSize: number;
  q: string;
  categoryId: 'all' | string;
  stockMode: 'all' | StockMode;
  status: 'all' | 'active' | 'inactive';
}

export interface CatalogCategoriesFilterState {
  page: number;
  pageSize: number;
  q: string;
  stockMode: 'all' | StockMode;
  status: 'all' | 'active' | 'inactive';
}

export interface CatalogUnitsFilterState {
  page: number;
  pageSize: number;
  q: string;
  status: 'all' | 'active' | 'inactive';
}

export interface CatalogItemsResponse {
  items: CatalogItemRow[];
  pagination: PaginationMeta;
  filters: CatalogItemsFilterState;
}

export interface CatalogCategoriesResponse {
  items: Category[];
  pagination: PaginationMeta;
  filters: CatalogCategoriesFilterState;
}

export interface CatalogUnitsResponse {
  items: Unit[];
  pagination: PaginationMeta;
  filters: CatalogUnitsFilterState;
}

export interface CatalogInitialPayload {
  activeTab: CatalogTab;
  itemsData: CatalogItemsResponse;
  categoriesData: CatalogCategoriesResponse;
  unitsData: CatalogUnitsResponse;
  categoryOptions: Pick<Category, 'id' | 'name' | 'stock_mode' | 'is_active'>[];
  unitOptions: Pick<Unit, 'id' | 'name' | 'abbreviation' | 'is_active'>[];
}

export function parseCatalogTab(raw: string | null | undefined): CatalogTab {
  if (raw === 'categories' || raw === 'units') {
    return raw;
  }
  return 'items';
}

export function parseCatalogItemFilters(params: {
  get: (name: string) => string | null;
}): CatalogItemsFilterState {
  const { page, pageSize, q } = parsePaginationParams(params, 10, 50);
  const rawCat = params.get('categoryId');
  const rawMode = params.get('stockMode');
  const rawStatus = params.get('status');

  return {
    page,
    pageSize,
    q,
    categoryId: rawCat && rawCat !== 'all' ? rawCat : 'all',
    stockMode: rawMode === 'standard' || rawMode === 'meter' ? rawMode : 'all',
    status: rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : 'all',
  };
}

export function parseCatalogCategoryFilters(params: {
  get: (name: string) => string | null;
}): CatalogCategoriesFilterState {
  const { page, pageSize, q } = parsePaginationParams(params, 10, 50);
  const rawMode = params.get('stockMode');
  const rawStatus = params.get('status');

  return {
    page,
    pageSize,
    q,
    stockMode: rawMode === 'standard' || rawMode === 'meter' ? rawMode : 'all',
    status: rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : 'all',
  };
}

export function parseCatalogUnitFilters(params: {
  get: (name: string) => string | null;
}): CatalogUnitsFilterState {
  const { page, pageSize, q } = parsePaginationParams(params, 10, 50);
  const rawStatus = params.get('status');

  return {
    page,
    pageSize,
    q,
    status: rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : 'all',
  };
}

export async function queryCatalogOptions(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
) {
  const [{ data: categories, error: catErr }, { data: units, error: unitErr }] = await Promise.all([
    supabase.from('categories').select('id, name, stock_mode, is_active').order('name'),
    supabase.from('units').select('id, name, abbreviation, is_active').order('name'),
  ]);

  if (catErr) throw new Error(`Failed loading category options: ${catErr.message}`);
  if (unitErr) throw new Error(`Failed loading unit options: ${unitErr.message}`);

  return {
    categoryOptions: categories ?? [],
    unitOptions: units ?? [],
  };
}

export async function queryCatalogItems(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  filters: CatalogItemsFilterState,
): Promise<CatalogItemsResponse> {
  const options = await queryCatalogOptions(supabase);
  const categoryMap = new Map(options.categoryOptions.map((c) => [c.id, c]));
  const unitMap = new Map(options.unitOptions.map((u) => [u.id, u]));

  let query = supabase
    .from('items')
    .select('*', { count: 'exact' })
    .order('name', { ascending: true });

  if (filters.q) {
    query = query.or(
      `name.ilike.%${filters.q}%,name_hindi.ilike.%${filters.q}%,description.ilike.%${filters.q}%`,
    );
  }
  if (filters.categoryId !== 'all') {
    query = query.eq('category_id', filters.categoryId);
  }
  if (filters.stockMode !== 'all') {
    const matchingCategoryIds = options.categoryOptions
      .filter((c) => c.stock_mode === filters.stockMode)
      .map((c) => c.id);
    if (matchingCategoryIds.length === 0) {
      return {
        items: [],
        pagination: buildPaginationMeta(1, filters.pageSize, 0),
        filters,
      };
    }
    query = query.in('category_id', matchingCategoryIds);
  }
  if (filters.status === 'active') {
    query = query.eq('is_active', true);
  } else if (filters.status === 'inactive') {
    query = query.eq('is_active', false);
  }

  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;
  const { data, count, error } = await query.range(from, to);

  if (error) {
    throw new Error(`Failed loading catalog items: ${error.message}`);
  }

  return {
    items: (data ?? []).map((item) => {
      const cat = categoryMap.get(item.category_id);
      const unit = unitMap.get(item.unit_id);
      return {
        ...item,
        category_name: cat?.name ?? 'Unknown',
        category_stock_mode: cat?.stock_mode ?? 'standard',
        unit_name: unit?.name ?? 'Unit',
        unit_abbreviation: unit?.abbreviation ?? '',
      };
    }),
    pagination: buildPaginationMeta(filters.page, filters.pageSize, count ?? 0),
    filters,
  };
}

export async function queryCatalogCategories(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  filters: CatalogCategoriesFilterState,
): Promise<CatalogCategoriesResponse> {
  let query = supabase
    .from('categories')
    .select('*', { count: 'exact' })
    .order('name', { ascending: true });

  if (filters.q) {
    query = query.or(`name.ilike.%${filters.q}%,description.ilike.%${filters.q}%`);
  }
  if (filters.stockMode !== 'all') {
    query = query.eq('stock_mode', filters.stockMode);
  }
  if (filters.status === 'active') {
    query = query.eq('is_active', true);
  } else if (filters.status === 'inactive') {
    query = query.eq('is_active', false);
  }

  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;
  const { data, count, error } = await query.range(from, to);

  if (error) {
    throw new Error(`Failed loading categories: ${error.message}`);
  }

  return {
    items: data ?? [],
    pagination: buildPaginationMeta(filters.page, filters.pageSize, count ?? 0),
    filters,
  };
}

export async function queryCatalogUnits(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  filters: CatalogUnitsFilterState,
): Promise<CatalogUnitsResponse> {
  let query = supabase
    .from('units')
    .select('*', { count: 'exact' })
    .order('name', { ascending: true });

  if (filters.q) {
    query = query.or(
      `name.ilike.%${filters.q}%,abbreviation.ilike.%${filters.q}%,description.ilike.%${filters.q}%`,
    );
  }
  if (filters.status === 'active') {
    query = query.eq('is_active', true);
  } else if (filters.status === 'inactive') {
    query = query.eq('is_active', false);
  }

  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;
  const { data, count, error } = await query.range(from, to);

  if (error) {
    throw new Error(`Failed loading units: ${error.message}`);
  }

  return {
    items: data ?? [],
    pagination: buildPaginationMeta(filters.page, filters.pageSize, count ?? 0),
    filters,
  };
}
