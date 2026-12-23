import {
  APP_SETTING_KEYS,
  AppSettingsUpdateSchema,
  DEFAULT_SETTINGS,
  parseSettingsRows,
  type AppSettingsMap,
  type AppSettingsUpdateInput,
  type Json,
} from '@gla-canteen/shared';
import type { createSupabaseServerClient } from '@/lib/supabase/server';

export interface SettingsAuditEntry {
  id: number;
  key: string;
  action: string;
  oldValue: string;
  newValue: string;
  isSecret: boolean;
  actorId: string | null;
  actorLabel: string;
  at: string;
}

export interface SettingsPayload {
  settings: AppSettingsMap;
  smtpPasswordConfigured: boolean;
  audit: SettingsAuditEntry[];
}

export interface RawAppSettingRow {
  key: string;
  value: unknown;
  is_secret: boolean;
}

export interface RawAuditLogRow {
  id: number;
  row_id: string | null;
  action: string;
  old_data: unknown;
  new_data: unknown;
  actor: string | null;
  at: string;
}

export interface ActorSummary {
  id: string;
  username: string;
  name: string;
}

export function extractSettingsForClient(rows: readonly RawAppSettingRow[]): {
  settings: AppSettingsMap;
  smtpPasswordConfigured: boolean;
} {
  // Never expose secret setting values or ciphertext to the client
  const publicRows = rows.filter((row) => !row.is_secret);
  const settings = parseSettingsRows(publicRows);

  const smtpSecretRow = rows.find((row) => row.key === 'smtp_password' && row.is_secret);
  const smtpPasswordConfigured = Boolean(
    smtpSecretRow &&
    typeof smtpSecretRow.value === 'string' &&
    smtpSecretRow.value.trim().length > 0,
  );

  return {
    settings: { ...DEFAULT_SETTINGS, ...settings },
    smtpPasswordConfigured,
  };
}

function formatAuditValue(data: unknown, forceSecretRedaction: boolean): string {
  if (!data || typeof data !== 'object') {
    return '—';
  }
  const record = data as Record<string, unknown>;
  if (forceSecretRedaction || record.is_secret === true) {
    return '[REDACTED]';
  }
  if (!('value' in record) || record.value === undefined) {
    return '—';
  }
  return JSON.stringify(record.value);
}

export function formatSettingsAuditRows(
  rows: readonly RawAuditLogRow[],
  actors: readonly ActorSummary[],
): SettingsAuditEntry[] {
  const actorMap = new Map(actors.map((actor) => [actor.id, `${actor.name} (@${actor.username})`]));

  return rows.map((row) => {
    const oldRec =
      row.old_data && typeof row.old_data === 'object'
        ? (row.old_data as Record<string, unknown>)
        : null;
    const newRec =
      row.new_data && typeof row.new_data === 'object'
        ? (row.new_data as Record<string, unknown>)
        : null;

    const isSecret = Boolean(oldRec?.is_secret === true || newRec?.is_secret === true);
    const actorLabel = row.actor ? (actorMap.get(row.actor) ?? row.actor) : 'System / Seed';

    return {
      id: row.id,
      key: row.row_id ?? 'unknown',
      action: row.action,
      oldValue: formatAuditValue(row.old_data, isSecret),
      newValue: formatAuditValue(row.new_data, isSecret),
      isSecret,
      actorId: row.actor,
      actorLabel,
      at: row.at,
    };
  });
}

export async function loadSettingsData(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
): Promise<SettingsPayload> {
  const [{ data: settingRows, error: settingsError }, { data: auditRows, error: auditError }] =
    await Promise.all([
      supabase.from('app_settings').select('key, value, is_secret').order('key'),
      supabase
        .from('audit_log')
        .select('id, row_id, action, old_data, new_data, actor, at')
        .eq('table_name', 'app_settings')
        .order('id', { ascending: false })
        .limit(50),
    ]);

  if (settingsError) {
    throw new Error(`Failed to load application settings: ${settingsError.message}`);
  }
  if (auditError) {
    throw new Error(`Failed to load settings audit history: ${auditError.message}`);
  }

  const actorIds = Array.from(
    new Set(
      (auditRows ?? [])
        .map((row) => row.actor)
        .filter((actor): actor is string => typeof actor === 'string' && actor.length > 0),
    ),
  );

  let actors: ActorSummary[] = [];
  if (actorIds.length > 0) {
    const { data: profileRows } = await supabase
      .from('profiles')
      .select('id, username, name')
      .in('id', actorIds);
    actors = profileRows ?? [];
  }

  const { settings, smtpPasswordConfigured } = extractSettingsForClient(settingRows ?? []);
  const audit = formatSettingsAuditRows(auditRows ?? [], actors);

  return {
    settings,
    smtpPasswordConfigured,
    audit,
  };
}

export async function saveSettingsViaRpc(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  rawInput: unknown,
  encryptionKey: string,
): Promise<{ updated_keys: string[]; secret_updated: boolean }> {
  const parsed: AppSettingsUpdateInput = AppSettingsUpdateSchema.parse(rawInput);
  const { smtp_password, ...nonSecretValues } = parsed;

  if (smtp_password && smtp_password.length > 0 && !encryptionKey) {
    throw new Error(
      'APP_SETTINGS_ENCRYPTION_KEY is not configured on the web server to encrypt SMTP passwords.',
    );
  }

  const settingsJson: Record<string, Json> = {};
  for (const key of APP_SETTING_KEYS) {
    settingsJson[key] = nonSecretValues[key] as Json;
  }

  const { data, error } = await supabase.rpc('save_app_settings', {
    p_settings: settingsJson,
    p_smtp_password: smtp_password && smtp_password.length > 0 ? smtp_password : undefined,
    p_encryption_key: smtp_password && smtp_password.length > 0 ? encryptionKey : undefined,
  });

  if (error) {
    throw new Error(error.message);
  }

  const result = (data ?? {}) as { updated_keys?: string[]; secret_updated?: boolean };
  return {
    updated_keys: Array.isArray(result.updated_keys) ? result.updated_keys : [],
    secret_updated: Boolean(result.secret_updated),
  };
}
