import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanteenSupabaseClient } from '@gla-canteen/shared';
import type { EmailSender } from './email.js';
import { BACKUP_TABLES, runBackupJob } from './jobs/backup.js';
import type { Logger } from './logger.js';
import { WorkerScheduler, formatLocalClock } from './scheduler.js';

function createSilentLogger(): Logger {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

function createFakeSupabaseForScheduler(options?: {
  settings?: Array<{ key: string; value: unknown }>;
  lockResults?: Record<string, boolean>;
  uploadError?: string | null;
}) {
  const settings = options?.settings ?? [
    { key: 'timezone', value: 'Asia/Kolkata' },
    { key: 'auto_unlock_enabled', value: true },
    { key: 'auto_unlock_time', value: '02:00' },
    { key: 'backup_enabled', value: true },
    { key: 'backup_time', value: '05:00' },
    { key: 'backup_retention_days', value: 30 },
    { key: 'backup_recipients', value: ['ops@gla.ac.in'] },
    { key: 'smtp_host', value: 'smtp.example.local' },
    { key: 'smtp_port', value: 587 },
    { key: 'smtp_user', value: 'canteen-bot' },
  ];

  const rpcCalls: Array<{ fn: string; args: unknown }> = [];
  const backupRunsUpdates: unknown[] = [];
  const uploadedPaths: string[] = [];

  const supabase = {
    from(table: string) {
      if (table === 'app_settings') {
        return {
          select: async () => ({ data: settings, error: null }),
        };
      }
      if (table === 'backup_runs') {
        return {
          select: async () => ({ data: [], error: null }),
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: 'run-1' }, error: null }),
            }),
          }),
          update: (payload: unknown) => {
            backupRunsUpdates.push(payload);
            return {
              eq: async () => ({ data: null, error: null }),
            };
          },
        };
      }
      if (table === 'alert_rules') {
        return {
          select: () => ({
            eq: async () => ({ data: [], error: null }),
          }),
        };
      }
      // Generic table export for backup
      return {
        select: async () => ({ data: [], error: null }),
      };
    },
    storage: {
      from: () => ({
        upload: async (path: string) => {
          if (options?.uploadError) {
            return { data: null, error: { message: options.uploadError } };
          }
          uploadedPaths.push(path);
          return { data: { path }, error: null };
        },
        list: async () => ({ data: [], error: null }),
        remove: async () => ({ data: [], error: null }),
      }),
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      if (fn === 'acquire_worker_job_lock') {
        const key = `${String(args.p_job_name)}:${String(args.p_slot)}`;
        const allowed = options?.lockResults?.[key] ?? true;
        return { data: allowed, error: null };
      }
      if (fn === 'get_decrypted_secret_setting') {
        return { data: 'decrypted-smtp-secret', error: null };
      }
      if (fn === 'unlock_all_locked_canteens') {
        return { data: { unlocked_count: 2, canteen_ids: ['c1', 'c2'] }, error: null };
      }
      return { data: null, error: null };
    },
  } as unknown as CanteenSupabaseClient;

  return { supabase, settings, rpcCalls, backupRunsUpdates, uploadedPaths };
}

describe('WorkerScheduler with fake clock & mocked SMTP', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats local wall-clock HH:MM for Asia/Kolkata', () => {
    // 20:30 UTC == 02:00 IST next day
    const d = new Date('2026-12-20T20:30:00Z');
    expect(formatLocalClock(d, 'Asia/Kolkata')).toEqual({
      localDate: '2026-12-21',
      hhmm: '02:00',
    });
  });

  it('triggers auto_unlock and backup dynamically as app_settings change across ticks', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-21T01:59:00+05:30'));

    const { supabase, settings, rpcCalls, uploadedPaths } = createFakeSupabaseForScheduler();
    const sentEmails: Array<{ to: string[]; subject: string; attachmentsCount: number }> = [];
    const emailSender: EmailSender = {
      send: async (_cfg, msg) => {
        sentEmails.push({
          to: msg.to,
          subject: msg.subject,
          attachmentsCount: msg.attachments?.length ?? 0,
        });
        return { messageId: 'mock-msg-1' };
      },
    };

    const scheduler = new WorkerScheduler({
      supabase,
      emailSender,
      encryptionKey: 'enc-key',
      bucket: 'backups',
      smtpFallback: { host: '', user: '', pass: '', from: 'bot@gla.ac.in' },
      instanceId: 'worker-a',
      logger: createSilentLogger(),
      tickIntervalMs: 60_000,
    });

    scheduler.start();

    // Advance 1 minute -> 02:00 IST -> interval fires tick() and runs auto_unlock
    await vi.advanceTimersByTimeAsync(60_000);
    expect(rpcCalls.some((c) => c.fn === 'unlock_all_locked_canteens')).toBe(true);
    expect(uploadedPaths).toHaveLength(0);

    // Website updates backup_time to 02:01 without restarting worker
    const backupTimeSetting = settings.find((s) => s.key === 'backup_time')!;
    backupTimeSetting.value = '02:01';

    // Advance 1 minute -> 02:01 IST -> interval fires tick() and runs backup + mocked SMTP
    await vi.advanceTimersByTimeAsync(60_000);
    await scheduler.stop();

    expect(uploadedPaths).toHaveLength(1);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]!.attachmentsCount).toBe(1);
  });

  it('skips job execution when advisory lock is held by another worker instance', async () => {
    const fakeNow = new Date('2026-12-21T02:00:00+05:30');
    const { supabase, rpcCalls } = createFakeSupabaseForScheduler({
      lockResults: {
        'auto_unlock:2026-12-21:02:00': false,
        'alerts:2026-12-21:02:00': false,
      },
    });
    const emailSender: EmailSender = {
      send: async () => ({ messageId: 'unused' }),
    };

    const scheduler = new WorkerScheduler({
      supabase,
      emailSender,
      encryptionKey: 'enc-key',
      bucket: 'backups',
      smtpFallback: { host: '', user: '', pass: '', from: '' },
      instanceId: 'worker-b',
      logger: createSilentLogger(),
      nowFn: () => fakeNow,
    });

    const summary = await scheduler.tick();
    expect(summary.ranAutoUnlock).toBe(false);
    expect(summary.ranAlerts).toBe(false);
    expect(rpcCalls.some((c) => c.fn === 'unlock_all_locked_canteens')).toBe(false);
  });

  it('records failed backup_runs and emails alert when backup fails', async () => {
    const { supabase, backupRunsUpdates } = createFakeSupabaseForScheduler({
      uploadError: 'Storage bucket unavailable',
    });
    const alertEmails: string[] = [];
    const emailSender: EmailSender = {
      send: async (cfg, msg) => {
        expect(cfg.pass).toBe('decrypted-smtp-secret');
        alertEmails.push(msg.subject);
        return { messageId: 'alert-msg-1' };
      },
    };

    expect(BACKUP_TABLES).toContain('backup_runs');

    await expect(
      runBackupJob({
        supabase,
        emailSender,
        settings: {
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
          backup_recipients: ['ops@gla.ac.in'],
          smtp_host: 'smtp.example.local',
          smtp_port: 587,
          smtp_user: 'canteen-bot',
          attendance_edit_window_days: 2,
          late_grace_minutes: 10,
          mobile_min_version: '5.0.0',
          mobile_current_version: '5.0.3',
          payroll_unmarked_attendance_mode: 'block',
          require_second_super_admin_for_clear: true,
        },
        encryptionKey: 'enc-key',
        smtpFallback: { host: '', user: '', pass: '', from: 'bot@gla.ac.in' },
        bucket: 'backups',
        trigger: 'scheduled',
        now: new Date('2026-12-21T05:00:00+05:30'),
        logger: createSilentLogger(),
      }),
    ).rejects.toThrow(/Storage bucket unavailable/);

    expect(backupRunsUpdates).toHaveLength(1);
    expect((backupRunsUpdates[0] as { status: string }).status).toBe('failed');
    expect(alertEmails).toEqual(['[ALERT][GLA Canteen v2] Backup Failed (scheduled)']);
  });
});
