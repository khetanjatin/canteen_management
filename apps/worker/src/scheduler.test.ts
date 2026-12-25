import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanteenDbClient } from '@gla-canteen/shared';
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

function createFakeDbForScheduler(options?: {
  settings?: Array<{ key: string; value: unknown }>;
  lockResults?: Record<string, boolean>;
  failTableExport?: boolean;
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
  const backupRunsUpdates: Array<{ status: string; storage_path?: string }> = [];

  const db = {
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
          update: (payload: { status: string; storage_path?: string }) => {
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
      return {
        select: async () =>
          options?.failTableExport
            ? { data: null, error: { message: 'Postgres export failure' } }
            : { data: [], error: null },
      };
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
  } as unknown as CanteenDbClient;

  return { db, settings, rpcCalls, backupRunsUpdates };
}

describe('WorkerScheduler with fake clock & mocked SMTP', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    vi.useRealTimers();
    for (const dir of tempDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('formats local wall-clock HH:MM for Asia/Kolkata', () => {
    const d = new Date('2026-12-20T20:30:00Z');
    expect(formatLocalClock(d, 'Asia/Kolkata')).toEqual({
      localDate: '2026-12-21',
      hhmm: '02:00',
    });
  });

  it('triggers auto_unlock and backup dynamically as app_settings change across ticks', async () => {
    const backupDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gla-worker-sched-'));
    tempDirs.push(backupDir);

    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-21T01:59:00+05:30'));

    const { db, settings, rpcCalls, backupRunsUpdates } = createFakeDbForScheduler();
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
      db,
      emailSender,
      encryptionKey: 'enc-key',
      backupDir,
      smtpFallback: { host: '', user: '', pass: '', from: 'bot@gla.ac.in' },
      instanceId: 'worker-a',
      logger: createSilentLogger(),
      tickIntervalMs: 60_000,
    });

    scheduler.start();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(rpcCalls.some((c) => c.fn === 'unlock_all_locked_canteens')).toBe(true);
    expect(backupRunsUpdates).toHaveLength(0);

    const backupTimeSetting = settings.find((s) => s.key === 'backup_time')!;
    backupTimeSetting.value = '02:01';

    await vi.advanceTimersByTimeAsync(60_000);
    await scheduler.stop();

    expect(backupRunsUpdates).toHaveLength(1);
    expect(backupRunsUpdates[0]?.status).toBe('success');
    const savedPath = path.join(backupDir, backupRunsUpdates[0]!.storage_path!);
    const stat = await fs.stat(savedPath);
    expect(stat.size).toBeGreaterThan(0);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]!.attachmentsCount).toBe(1);
  });

  it('skips job execution when advisory lock is held by another worker instance', async () => {
    const backupDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gla-worker-lock-'));
    tempDirs.push(backupDir);

    const fakeNow = new Date('2026-12-21T02:00:00+05:30');
    const { db, rpcCalls } = createFakeDbForScheduler({
      lockResults: {
        'auto_unlock:2026-12-21:02:00': false,
        'alerts:2026-12-21:02:00': false,
      },
    });
    const emailSender: EmailSender = {
      send: async () => ({ messageId: 'unused' }),
    };

    const scheduler = new WorkerScheduler({
      db,
      emailSender,
      encryptionKey: 'enc-key',
      backupDir,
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
    const backupDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gla-worker-fail-'));
    tempDirs.push(backupDir);

    const { db, backupRunsUpdates } = createFakeDbForScheduler({
      failTableExport: true,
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
        db,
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
          biometric_login_enabled: true,
          biometric_lock_timeout_minutes: 5,
          biometric_allowed_roles: ['manager', 'admin', 'super_admin'],
          payroll_unmarked_attendance_mode: 'block',
          require_second_super_admin_for_clear: true,
        },
        encryptionKey: 'enc-key',
        smtpFallback: { host: '', user: '', pass: '', from: 'bot@gla.ac.in' },
        backupDir,
        trigger: 'scheduled',
        now: new Date('2026-12-21T05:00:00+05:30'),
        logger: createSilentLogger(),
      }),
    ).rejects.toThrow(/Postgres export failure/);

    expect(backupRunsUpdates).toHaveLength(1);
    expect(backupRunsUpdates[0]!.status).toBe('failed');
    expect(alertEmails).toEqual(['[ALERT][GLA Canteen v2] Backup Failed (scheduled)']);
  });
});
