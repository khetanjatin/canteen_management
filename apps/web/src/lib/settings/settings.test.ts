import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@gla-canteen/shared';
import { toSettingsDraft, validateSettingsDraft } from './groups';
import { extractSettingsForClient, formatSettingsAuditRows } from './server';

describe('Settings validation, write-only secrets, and audit formatting', () => {
  it('never exposes secret setting values to the client', () => {
    const extracted = extractSettingsForClient([
      { key: 'timezone', value: 'Asia/Kolkata', is_secret: false },
      { key: 'smtp_password', value: 'base64-ciphertext-never-leaked', is_secret: true },
    ]);

    expect(extracted.smtpPasswordConfigured).toBe(true);
    expect(JSON.stringify(extracted.settings)).not.toContain('base64-ciphertext-never-leaked');
  });

  it('formats audit trail with actor identity and redacted secrets', () => {
    const entries = formatSettingsAuditRows(
      [
        {
          id: 1,
          row_id: 'smtp_password',
          action: 'UPDATE',
          old_data: { key: 'smtp_password', value: '[REDACTED]', is_secret: true },
          new_data: { key: 'smtp_password', value: '[REDACTED]', is_secret: true },
          actor: '00000000-0000-0000-0000-000000000001',
          at: '2026-12-20T15:00:00Z',
        },
        {
          id: 2,
          row_id: 'late_grace_minutes',
          action: 'UPDATE',
          old_data: { key: 'late_grace_minutes', value: 10, is_secret: false },
          new_data: { key: 'late_grace_minutes', value: 15, is_secret: false },
          actor: '00000000-0000-0000-0000-000000000001',
          at: '2026-12-20T15:05:00Z',
        },
      ],
      [
        {
          id: '00000000-0000-0000-0000-000000000001',
          username: 'owner',
          name: 'Canteen Owner',
        },
      ],
    );

    expect(entries[0]).toMatchObject({
      key: 'smtp_password',
      actorLabel: 'Canteen Owner (@owner)',
      oldValue: '[REDACTED]',
      newValue: '[REDACTED]',
      isSecret: true,
    });
    expect(entries[1]).toMatchObject({
      key: 'late_grace_minutes',
      oldValue: '10',
      newValue: '15',
      isSecret: false,
    });
  });

  it('validates settings groups with shared zod schema and omits blank smtp_password', () => {
    const validDraft = toSettingsDraft(DEFAULT_SETTINGS);
    validDraft.recipientsText = 'ops@example.com, finance@example.com';

    const okResult = validateSettingsDraft(validDraft);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.data.backup_recipients).toEqual(['ops@example.com', 'finance@example.com']);
      expect(okResult.data.biometric_login_enabled).toBe(true);
      expect(okResult.data.biometric_lock_timeout_minutes).toBe(5);
      expect(okResult.data.biometric_allowed_roles).toEqual(['manager', 'admin', 'super_admin']);
      expect(okResult.data.smtp_password).toBeUndefined();
    }

    const invalidDraft = toSettingsDraft(DEFAULT_SETTINGS);
    invalidDraft.auto_unlock_time = '25:99';
    invalidDraft.critical_stock_threshold = 50;
    invalidDraft.low_stock_threshold = 10;
    invalidDraft.recipientsText = 'not-an-email';

    const errResult = validateSettingsDraft(invalidDraft);
    expect(errResult.ok).toBe(false);
    if (!errResult.ok) {
      expect(errResult.fieldErrors.auto_unlock_time).toBeDefined();
      expect(errResult.fieldErrors.critical_stock_threshold).toBeDefined();
      expect(errResult.fieldErrors.backup_recipients).toBeDefined();
    }
  });
});
