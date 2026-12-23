import { parseSettingsRows, type BackupRun, type ClearDataRequest } from '@gla-canteen/shared';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/pagination';
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadWorkspaceClockContext } from '@/lib/workspace/server-time';

export interface CollectionStatRow {
  table_name: string;
  row_count: number;
}

export interface BackupRunView extends BackupRun {
  triggered_by_label: string | null;
}

export interface ClearDataRequestView extends ClearDataRequest {
  requested_by_label: string;
  approved_by_label: string | null;
}

export interface BackupsDashboardPayload {
  serverBusinessDate: string;
  timezone: string;
  runs: BackupRunView[];
  runsPagination: PaginationMeta;
  latestSuccessfulRun: BackupRunView | null;
  collectionStats: CollectionStatRow[];
  recipients: string[];
  backupEnabled: boolean;
  backupTime: string;
  backupRetentionDays: number;
  requireSecondSuperAdminForClear: boolean;
  clearRequests: ClearDataRequestView[];
}

export async function loadBackupsDashboardData(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  searchParams: { get: (name: string) => string | null },
): Promise<BackupsDashboardPayload> {
  const { page, pageSize } = parsePaginationParams(searchParams, 10, 50);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const [
    clock,
    { data: runsRows, count: runsCount, error: runsErr },
    { data: latestRunRow },
    { data: statsRaw, error: statsErr },
    { data: settingRows, error: settingsErr },
    { data: clearReqRows, error: clearErr },
    { data: profilesRows },
  ] = await Promise.all([
    loadWorkspaceClockContext(supabase),
    supabase
      .from('backup_runs')
      .select('*', { count: 'exact' })
      .order('started_at', { ascending: false })
      .range(from, to),
    supabase
      .from('backup_runs')
      .select('*')
      .eq('status', 'success')
      .not('storage_path', 'is', null)
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.rpc('get_collection_stats'),
    supabase.from('app_settings').select('key, value, is_secret').eq('is_secret', false),
    supabase
      .from('clear_data_requests')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(15),
    supabase.from('profiles').select('id, username, name'),
  ]);

  if (runsErr) throw new Error(`Failed loading backup_runs: ${runsErr.message}`);
  if (statsErr) throw new Error(`Failed loading collection stats: ${statsErr.message}`);
  if (settingsErr) throw new Error(`Failed loading backup settings: ${settingsErr.message}`);
  if (clearErr) throw new Error(`Failed loading clear_data_requests: ${clearErr.message}`);

  const profileMap = new Map((profilesRows ?? []).map((p) => [p.id, `${p.name} (@${p.username})`]));

  const parsedSettings = parseSettingsRows(settingRows ?? []);
  const mapRun = (row: BackupRun): BackupRunView => ({
    ...row,
    triggered_by_label: row.triggered_by
      ? (profileMap.get(row.triggered_by) ?? row.triggered_by)
      : 'Scheduler',
  });

  const runs = (runsRows ?? []).map(mapRun);
  const collectionStats = Array.isArray(statsRaw)
    ? (statsRaw as unknown as CollectionStatRow[])
    : [];

  const clearRequests: ClearDataRequestView[] = (clearReqRows ?? []).map((r) => ({
    ...r,
    requested_by_label: profileMap.get(r.requested_by) ?? r.requested_by,
    approved_by_label: r.approved_by ? (profileMap.get(r.approved_by) ?? r.approved_by) : null,
  }));

  return {
    serverBusinessDate: clock.businessDate,
    timezone: clock.timezone,
    runs,
    runsPagination: buildPaginationMeta(page, pageSize, runsCount ?? 0),
    latestSuccessfulRun: latestRunRow ? mapRun(latestRunRow) : null,
    collectionStats,
    recipients: parsedSettings.backup_recipients,
    backupEnabled: parsedSettings.backup_enabled,
    backupTime: parsedSettings.backup_time,
    backupRetentionDays: parsedSettings.backup_retention_days,
    requireSecondSuperAdminForClear: parsedSettings.require_second_super_admin_for_clear,
    clearRequests,
  };
}
