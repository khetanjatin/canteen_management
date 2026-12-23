import type { Canteen } from '@gla-canteen/shared';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/pagination';
import type { createSupabaseServerClient } from '@/lib/supabase/server';

export interface CanteensFilterState {
  page: number;
  pageSize: number;
  q: string;
  type: 'all' | 'main' | 'sub';
  lockStatus: 'all' | 'locked' | 'open';
  trackStock: 'all' | 'tracked' | 'untracked';
}

export interface CanteensListResponse {
  items: Canteen[];
  pagination: PaginationMeta;
  filters: CanteensFilterState;
}

export interface CanteenLockHistoryEntry {
  id: number;
  canteen_id: string;
  action: 'LOCK' | 'UNLOCK' | 'AUTO_UNLOCK';
  reason: string | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_username: string | null;
  at: string;
}

export function parseCanteenFilters(params: {
  get: (name: string) => string | null;
}): CanteensFilterState {
  const { page, pageSize, q } = parsePaginationParams(params, 10, 50);
  const rawType = params.get('type');
  const rawLock = params.get('lockStatus');
  const rawTrack = params.get('trackStock');

  return {
    page,
    pageSize,
    q,
    type: rawType === 'main' || rawType === 'sub' ? rawType : 'all',
    lockStatus: rawLock === 'locked' || rawLock === 'open' ? rawLock : 'all',
    trackStock: rawTrack === 'tracked' || rawTrack === 'untracked' ? rawTrack : 'all',
  };
}

export async function queryCanteens(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  filters: CanteensFilterState,
): Promise<CanteensListResponse> {
  let query = supabase
    .from('canteens')
    .select('*', { count: 'exact' })
    .order('type', { ascending: true })
    .order('name', { ascending: true });

  if (filters.q) {
    query = query.or(
      `name.ilike.%${filters.q}%,location.ilike.%${filters.q}%,contact_number.ilike.%${filters.q}%`,
    );
  }
  if (filters.type !== 'all') {
    query = query.eq('type', filters.type);
  }
  if (filters.lockStatus === 'locked') {
    query = query.eq('is_locked', true);
  } else if (filters.lockStatus === 'open') {
    query = query.eq('is_locked', false);
  }
  if (filters.trackStock === 'tracked') {
    query = query.eq('track_stock', true);
  } else if (filters.trackStock === 'untracked') {
    query = query.eq('track_stock', false);
  }

  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;
  const { data, count, error } = await query.range(from, to);

  if (error) {
    throw new Error(`Failed loading canteens: ${error.message}`);
  }

  return {
    items: data ?? [],
    pagination: buildPaginationMeta(filters.page, filters.pageSize, count ?? 0),
    filters,
  };
}
