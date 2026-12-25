import { z } from 'zod';

const TimeHhMmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:MM 24-hour format');

export const AppSettingsSchemas = {
  timezone: z.string().trim().min(1),
  business_day_cutoff_hours: z.number().int().min(0).max(23),
  auto_unlock_enabled: z.boolean(),
  auto_unlock_time: TimeHhMmSchema,
  payment_tolerance: z.number().min(0),
  history_default_days: z.number().int().positive(),
  low_stock_threshold: z.number().min(0),
  critical_stock_threshold: z.number().min(0),
  backup_enabled: z.boolean(),
  backup_time: TimeHhMmSchema,
  backup_retention_days: z.number().int().positive(),
  backup_recipients: z.array(z.string().email()),
  smtp_host: z.string(),
  smtp_port: z.number().int().min(1).max(65535),
  smtp_user: z.string(),
  attendance_edit_window_days: z.number().int().min(0),
  late_grace_minutes: z.number().int().min(0),
  mobile_min_version: z.string().trim().min(1),
  mobile_current_version: z.string().trim().min(1),
  biometric_login_enabled: z.boolean(),
  biometric_lock_timeout_minutes: z.number().int().min(0).max(1440),
  biometric_allowed_roles: z.array(z.enum(['manager', 'admin', 'super_admin'])),
  payroll_unmarked_attendance_mode: z.enum(['block', 'warn']),
  require_second_super_admin_for_clear: z.boolean(),
} as const;

export type AppSettingKey = keyof typeof AppSettingsSchemas;

export type AppSettingsMap = {
  [K in AppSettingKey]: z.infer<(typeof AppSettingsSchemas)[K]>;
};

export const APP_SETTING_KEYS = Object.keys(AppSettingsSchemas) as AppSettingKey[];

export const DEFAULT_SETTINGS: AppSettingsMap = {
  timezone: 'Asia/Kolkata',
  business_day_cutoff_hours: 2,
  auto_unlock_enabled: true,
  auto_unlock_time: '02:00',
  payment_tolerance: 0.01,
  history_default_days: 30,
  low_stock_threshold: 20,
  critical_stock_threshold: 5,
  backup_enabled: true,
  backup_time: '05:00',
  backup_retention_days: 30,
  backup_recipients: [],
  smtp_host: '',
  smtp_port: 587,
  smtp_user: '',
  attendance_edit_window_days: 2,
  late_grace_minutes: 10,
  mobile_min_version: '5.0.0',
  mobile_current_version: '5.0.3',
  biometric_login_enabled: true,
  biometric_lock_timeout_minutes: 5,
  biometric_allowed_roles: ['manager', 'admin', 'super_admin'],
  payroll_unmarked_attendance_mode: 'block',
  require_second_super_admin_for_clear: true,
};

export const AppSettingKeySchema = z.enum(APP_SETTING_KEYS as [AppSettingKey, ...AppSettingKey[]]);

/**
 * Full settings schema validating all editable keys in app_settings,
 * plus write-only optional secret fields (never returned from reads).
 */
export const AppSettingsObjectSchema = z
  .object(AppSettingsSchemas)
  .refine((data) => data.critical_stock_threshold <= data.low_stock_threshold, {
    message: 'Critical stock threshold cannot exceed low stock threshold',
    path: ['critical_stock_threshold'],
  });

export const AppSettingsUpdateSchema = AppSettingsObjectSchema.safeExtend({
  smtp_password: z.string().max(256).optional(),
});

export type AppSettingsUpdateInput = z.infer<typeof AppSettingsUpdateSchema>;

export function parseSettingValue<K extends AppSettingKey>(
  key: K,
  raw: unknown,
): AppSettingsMap[K] {
  return AppSettingsSchemas[key].parse(raw) as AppSettingsMap[K];
}

export function parseSettingsRows(
  rows: ReadonlyArray<{ key: string; value: unknown }>,
): AppSettingsMap {
  const result: AppSettingsMap = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (row.key in AppSettingsSchemas) {
      const key = row.key as AppSettingKey;
      (result as Record<AppSettingKey, unknown>)[key] = parseSettingValue(key, row.value);
    }
  }
  return result;
}
