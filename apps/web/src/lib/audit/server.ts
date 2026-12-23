import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/pagination';
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import { isIsoDate, loadWorkspaceClockContext } from '@/lib/workspace/server-time';
import { computeRecordDiff, summarizeChangedFields, type RecordDiffField } from './diff';

export interface AuditFiltersState {
  page: number;
  pageSize: number;
  tableName: string; // 'all' | table
  actorId: string; // 'all' | 'system' | uuid
  action: string; // 'all' | action
  from: string; // '' | YYYY-MM-DD
  to: string; // '' | YYYY-MM-DD
  q: string;
}

export interface AuditLogRowView {
  id: number;
  table_name: string;
  row_id: string | null;
  action: string;
  actor: string | null;
  actor_label: string;
  at: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  diff_summary: string[];
  diff_fields: RecordDiffField[];
}

export interface AuditModulePayload {
  timezone: string;
  serverBusinessDate: string;
  filters: AuditFiltersState;
  pagination: PaginationMeta;
  tables: string[];
  actions: string[];
  actors: { id: string; username: string; name: string; role: string }[];
  rows: AuditLogRowView[];
}

export function getTimezoneOffsetMs(timeZone: string, referenceDate: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(referenceDate);

    const map = Object.fromEntries(parts.map((p) => [p.type, Number(p.value)]));
    const tzWallMs = Date.UTC(
      map.year ?? 2026,
      (map.month ?? 1) - 1,
      map.day ?? 1,
      (map.hour ?? 0) % 24,
      map.minute ?? 0,
      map.second ?? 0,
    );
    return tzWallMs - Math.floor(referenceDate.getTime() / 1000) * 1000;
  } catch {
    return 0;
  }
}

export function localDateToUtcIsoRange(
  fromDate: string,
  toDate: string,
  timezone: string,
): { startIso: string | null; endExclusiveIso: string | null } {
  const offsetMs = getTimezoneOffsetMs(timezone);
  let startIso: string | null = null;
  let endExclusiveIso: string | null = null;

  if (isIsoDate(fromDate)) {
    const [y, m, d] = fromDate.split('-').map(Number);
    const utcStartMs = Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1) - offsetMs;
    startIso = new Date(utcStartMs).toISOString();
  }
  if (isIsoDate(toDate)) {
    const [y, m, d] = toDate.split('-').map(Number);
    const utcEndExclMs = Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + 1) - offsetMs;
    endExclusiveIso = new Date(utcEndExclMs).toISOString();
  }
  return { startIso, endExclusiveIso };
}

export function parseAuditFilters(params: {
  get: (name: string) => string | null;
}): AuditFiltersState {
  const { page, pageSize, q } = parsePaginationParams(params, 20, 100);
  const tableName = (params.get('tableName') ?? 'all').trim() || 'all';
  const actorId = (params.get('actorId') ?? 'all').trim() || 'all';
  const action = (params.get('action') ?? 'all').trim() || 'all';
  const rawFrom = params.get('from');
  const rawTo = params.get('to');
  const from = isIsoDate(rawFrom) ? rawFrom : '';
  const to = isIsoDate(rawTo) ? rawTo : '';

  return {
    page,
    pageSize,
    tableName,
    actorId,
    action,
    from,
    to,
    q,
  };
}

export async function queryAuditLogs(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  searchParams: { get: (name: string) => string | null },
): Promise<AuditModulePayload> {
  const filters = parseAuditFilters(searchParams);

  const [clock, { data: profileRows }, { data: recentMetaRows }] = await Promise.all([
    loadWorkspaceClockContext(supabase),
    supabase.from('profiles').select('id, username, name, role').order('name', { ascending: true }),
    supabase
      .from('audit_log')
      .select('table_name, action')
      .order('id', { ascending: false })
      .limit(500),
  ]);

  const { startIso, endExclusiveIso } = localDateToUtcIsoRange(
    filters.from,
    filters.to,
    clock.timezone,
  );

  let query = supabase
    .from('audit_log')
    .select('*', { count: 'exact' })
    .order('at', { ascending: false })
    .order('id', { ascending: false });

  if (filters.tableName !== 'all') {
    query = query.eq('table_name', filters.tableName);
  }
  if (filters.actorId === 'system') {
    query = query.is('actor', null);
  } else if (filters.actorId !== 'all') {
    query = query.eq('actor', filters.actorId);
  }
  if (filters.action !== 'all') {
    query = query.eq('action', filters.action);
  }
  if (startIso) {
    query = query.gte('at', startIso);
  }
  if (endExclusiveIso) {
    query = query.lt('at', endExclusiveIso);
  }
  if (filters.q) {
    const clean = filters.q.replace(/[%_,]/g, '');
    if (clean) {
      query = query.or(
        `row_id.ilike.%${clean}%,table_name.ilike.%${clean}%,action.ilike.%${clean}%`,
      );
    }
  }

  const fromIndex = (filters.page - 1) * filters.pageSize;
  const toIndex = fromIndex + filters.pageSize - 1;
  const { data: logRows, count, error } = await query.range(fromIndex, toIndex);
  if (error) {
    throw new Error(error.message);
  }

  const profiles = profileRows ?? [];
  const profileMap = new Map(profiles.map((p) => [p.id, p]));

  const knownTables = new Set<string>([
    'app_settings',
    'canteens',
    'sales',
    'attendance',
    'salary_structures',
    'statutory_rules',
    'payroll_runs',
    'payslips',
    'alert_rules',
  ]);
  const knownActions = new Set<string>(['INSERT', 'UPDATE', 'DELETE', 'LOCK', 'UNLOCK']);

  for (const m of recentMetaRows ?? []) {
    if (m.table_name) knownTables.add(m.table_name);
    if (m.action) knownActions.add(m.action);
  }

  const rows: AuditLogRowView[] = (logRows ?? []).map((row) => {
    const oldData =
      row.old_data && typeof row.old_data === 'object' && !Array.isArray(row.old_data)
        ? (row.old_data as Record<string, unknown>)
        : null;
    const newData =
      row.new_data && typeof row.new_data === 'object' && !Array.isArray(row.new_data)
        ? (row.new_data as Record<string, unknown>)
        : null;

    const diffFields = computeRecordDiff(oldData, newData);
    const diffSummary = summarizeChangedFields(diffFields, 3);
    const actorProf = row.actor ? profileMap.get(row.actor) : undefined;

    return {
      id: row.id,
      table_name: row.table_name,
      row_id: row.row_id,
      action: row.action,
      actor: row.actor,
      actor_label: actorProf
        ? `${actorProf.name} (@${actorProf.username})`
        : row.actor
          ? row.actor.slice(0, 8)
          : 'System / Service',
      at: row.at,
      old_data: oldData,
      new_data: newData,
      diff_summary: diffSummary,
      diff_fields: diffFields,
    };
  });

  return {
    timezone: clock.timezone,
    serverBusinessDate: clock.businessDate,
    filters,
    pagination: buildPaginationMeta(count ?? rows.length, filters.page, filters.pageSize),
    tables: Array.from(knownTables).sort(),
    actions: Array.from(knownActions).sort(),
    actors: profiles,
    rows,
  };
}
