import {
  AppSettingsUpdateSchema,
  type AppSettingKey,
  type AppSettingsMap,
  type AppSettingsUpdateInput,
} from '@gla-canteen/shared';

export type SettingsGroupId =
  'time' | 'locking' | 'backups' | 'thresholds' | 'attendance_payroll' | 'mobile';

export interface SettingsGroupMeta {
  id: SettingsGroupId;
  title: string;
  description: string;
  keys: readonly AppSettingKey[];
}

export const SETTINGS_GROUPS: readonly SettingsGroupMeta[] = [
  {
    id: 'time',
    title: 'Time & Business Day',
    description: 'Configure business timezone, overnight cutoff hour, and history windows.',
    keys: ['timezone', 'business_day_cutoff_hours', 'history_default_days'],
  },
  {
    id: 'locking',
    title: 'Locking',
    description: 'Control scheduled daily auto-unlock of verified/locked canteens.',
    keys: ['auto_unlock_enabled', 'auto_unlock_time'],
  },
  {
    id: 'backups',
    title: 'Backups & SMTP',
    description:
      'Daily encrypted JSON/ZIP backup schedule, recipients, retention, destructive wipe approval, and outbound SMTP.',
    keys: [
      'backup_enabled',
      'backup_time',
      'backup_retention_days',
      'backup_recipients',
      'require_second_super_admin_for_clear',
      'smtp_host',
      'smtp_port',
      'smtp_user',
    ],
  },
  {
    id: 'thresholds',
    title: 'Thresholds',
    description: 'Payment reconciliation tolerance and stock level alert thresholds.',
    keys: ['payment_tolerance', 'low_stock_threshold', 'critical_stock_threshold'],
  },
  {
    id: 'attendance_payroll',
    title: 'Attendance & Payroll Defaults',
    description:
      'Manager attendance edit window, shift grace period, and payroll finalization mode.',
    keys: ['attendance_edit_window_days', 'late_grace_minutes', 'payroll_unmarked_attendance_mode'],
  },
  {
    id: 'mobile',
    title: 'Mobile App & Biometrics',
    description:
      'Minimum forced-update versions, latest advertised version, and mobile biometric lock rules.',
    keys: [
      'mobile_min_version',
      'mobile_current_version',
      'biometric_login_enabled',
      'biometric_lock_timeout_minutes',
      'biometric_allowed_roles',
    ],
  },
];

export function parseRecipientsText(raw: string): string[] {
  return raw
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function formatRecipientsText(recipients: readonly string[]): string {
  return recipients.join(', ');
}

export interface SettingsDraftState extends AppSettingsMap {
  recipientsText: string;
  smtpPasswordInput: string;
}

export function toSettingsDraft(settings: AppSettingsMap): SettingsDraftState {
  return {
    ...settings,
    recipientsText: formatRecipientsText(settings.backup_recipients),
    smtpPasswordInput: '',
  };
}

export function validateSettingsDraft(
  draft: SettingsDraftState,
):
  | { ok: true; data: AppSettingsUpdateInput }
  | { ok: false; fieldErrors: Record<string, string>; summary: string } {
  const candidate = {
    timezone: draft.timezone,
    business_day_cutoff_hours: draft.business_day_cutoff_hours,
    auto_unlock_enabled: draft.auto_unlock_enabled,
    auto_unlock_time: draft.auto_unlock_time,
    payment_tolerance: draft.payment_tolerance,
    history_default_days: draft.history_default_days,
    low_stock_threshold: draft.low_stock_threshold,
    critical_stock_threshold: draft.critical_stock_threshold,
    backup_enabled: draft.backup_enabled,
    backup_time: draft.backup_time,
    backup_retention_days: draft.backup_retention_days,
    backup_recipients: parseRecipientsText(draft.recipientsText),
    smtp_host: draft.smtp_host,
    smtp_port: draft.smtp_port,
    smtp_user: draft.smtp_user,
    attendance_edit_window_days: draft.attendance_edit_window_days,
    late_grace_minutes: draft.late_grace_minutes,
    mobile_min_version: draft.mobile_min_version,
    mobile_current_version: draft.mobile_current_version,
    biometric_login_enabled: draft.biometric_login_enabled,
    biometric_lock_timeout_minutes: draft.biometric_lock_timeout_minutes,
    biometric_allowed_roles: draft.biometric_allowed_roles,
    payroll_unmarked_attendance_mode: draft.payroll_unmarked_attendance_mode,
    require_second_super_admin_for_clear: draft.require_second_super_admin_for_clear,
    ...(draft.smtpPasswordInput.trim() ? { smtp_password: draft.smtpPasswordInput } : {}),
  };

  const parsed = AppSettingsUpdateSchema.safeParse(candidate);
  if (parsed.success) {
    return { ok: true, data: parsed.data };
  }

  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0] ? String(issue.path[0]) : '_form';
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }

  const firstMessage = parsed.error.issues[0]?.message ?? 'Validation failed.';
  return {
    ok: false,
    fieldErrors,
    summary: firstMessage,
  };
}
