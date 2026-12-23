import type { CanteenType, UserRole } from '@gla-canteen/shared';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/pagination';
import type { createSupabaseServerClient } from '@/lib/supabase/server';

export interface UserOptionCanteen {
  id: string;
  name: string;
  type: CanteenType;
}

export interface UserDirectoryRow {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  canteen_id: string | null;
  canteen_name: string | null;
  is_active: boolean;
  created_at: string;
}

export interface UsersFilterState {
  page: number;
  pageSize: number;
  q: string;
  role: 'all' | UserRole;
  status: 'all' | 'active' | 'inactive';
  canteenId: 'all' | string;
}

export interface UsersListResponse {
  items: UserDirectoryRow[];
  canteens: UserOptionCanteen[];
  pagination: PaginationMeta;
  filters: UsersFilterState;
}

export function parseUserFilters(params: {
  get: (name: string) => string | null;
}): UsersFilterState {
  const { page, pageSize, q } = parsePaginationParams(params, 10, 50);
  const rawRole = params.get('role');
  const rawStatus = params.get('status');
  const rawCanteen = params.get('canteenId');

  return {
    page,
    pageSize,
    q,
    role:
      rawRole === 'manager' || rawRole === 'admin' || rawRole === 'super_admin' ? rawRole : 'all',
    status: rawStatus === 'active' || rawStatus === 'inactive' ? rawStatus : 'all',
    canteenId: rawCanteen && rawCanteen !== 'all' ? rawCanteen : 'all',
  };
}

export async function queryUsers(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  filters: UsersFilterState,
): Promise<UsersListResponse> {
  // Never select email (synthetic internal login address) for client display
  let query = supabase
    .from('profiles')
    .select('id, username, name, role, canteen_id, is_active, created_at', { count: 'exact' })
    .order('created_at', { ascending: false });

  if (filters.q) {
    query = query.or(`username.ilike.%${filters.q}%,name.ilike.%${filters.q}%`);
  }
  if (filters.role !== 'all') {
    query = query.eq('role', filters.role);
  }
  if (filters.status === 'active') {
    query = query.eq('is_active', true);
  } else if (filters.status === 'inactive') {
    query = query.eq('is_active', false);
  }
  if (filters.canteenId !== 'all') {
    query = query.eq('canteen_id', filters.canteenId);
  }

  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;

  const [{ data: rows, count, error }, { data: canteenRows }] = await Promise.all([
    query.range(from, to),
    supabase.from('canteens').select('id, name, type').order('name'),
  ]);

  if (error) {
    throw new Error(`Failed loading users: ${error.message}`);
  }

  const canteens = canteenRows ?? [];
  const canteenMap = new Map(canteens.map((c) => [c.id, c.name]));

  return {
    items: (rows ?? []).map((row) => ({
      ...row,
      canteen_name: row.canteen_id ? (canteenMap.get(row.canteen_id) ?? null) : null,
    })),
    canteens,
    pagination: buildPaginationMeta(filters.page, filters.pageSize, count ?? 0),
    filters,
  };
}
