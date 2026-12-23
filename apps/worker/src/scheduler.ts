import {
  parseSettingsRows,
  type AppSettingsMap,
  type CanteenSupabaseClient,
} from '@gla-canteen/shared';
import type { EmailSender } from './email.js';
import { evaluateAlertsJob } from './jobs/alerts.js';
import { runAutoUnlockJob } from './jobs/auto-unlock.js';
import { runBackupJob } from './jobs/backup.js';
import type { Logger } from './logger.js';

export interface LocalClockSnapshot {
  localDate: string;
  hhmm: string;
}

export function formatLocalClock(now: Date, timezone: string): LocalClockSnapshot {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const map = new Map<string, string>();
  for (const part of formatter.formatToParts(now)) {
    if (part.type !== 'literal') {
      map.set(part.type, part.value);
    }
  }
  const year = map.get('year') ?? '1970';
  const month = map.get('month') ?? '01';
  const day = map.get('day') ?? '01';
  const hour = map.get('hour') ?? '00';
  const minute = map.get('minute') ?? '00';
  return {
    localDate: `${year}-${month}-${day}`,
    hhmm: `${hour}:${minute}`,
  };
}

export interface WorkerSchedulerOptions {
  supabase: CanteenSupabaseClient;
  emailSender: EmailSender;
  encryptionKey: string;
  bucket: string;
  smtpFallback: {
    host: string;
    port?: number;
    user: string;
    pass: string;
    from: string;
  };
  instanceId: string;
  logger: Logger;
  nowFn?: () => Date;
  tickIntervalMs?: number;
}

export interface TickSummary {
  localDate: string;
  hhmm: string;
  ranAutoUnlock: boolean;
  ranBackup: boolean;
  ranAlerts: boolean;
}

export class WorkerScheduler {
  private timer: NodeJS.Timeout | null = null;
  private inFlight: Promise<TickSummary> | null = null;
  private readonly nowFn: () => Date;

  constructor(private readonly opts: WorkerSchedulerOptions) {
    this.nowFn = opts.nowFn ?? (() => new Date());
  }

  async loadSettings(): Promise<AppSettingsMap> {
    const { data, error } = await this.opts.supabase.from('app_settings').select('key, value');
    if (error) {
      throw new Error(`Failed loading app_settings: ${error.message}`);
    }
    return parseSettingsRows(data ?? []);
  }

  private async runWithAdvisoryLock(
    jobName: string,
    slot: string,
    fn: () => Promise<void>,
  ): Promise<boolean> {
    const { data: acquired, error } = await this.opts.supabase.rpc('acquire_worker_job_lock', {
      p_job_name: jobName,
      p_slot: slot,
      p_owner: this.opts.instanceId,
      p_ttl_seconds: 300,
    });

    if (error) {
      this.opts.logger.error('scheduler.lock_error', {
        job_name: jobName,
        slot,
        error: error.message,
      });
      return false;
    }

    if (!acquired) {
      return false;
    }

    try {
      await fn();
      await this.opts.supabase.rpc('complete_worker_job_lock', {
        p_job_name: jobName,
        p_slot: slot,
        p_status: 'completed',
      });
      return true;
    } catch (err) {
      await this.opts.supabase.rpc('complete_worker_job_lock', {
        p_job_name: jobName,
        p_slot: slot,
        p_status: 'failed',
      });
      this.opts.logger.error('scheduler.job_failed', {
        job_name: jobName,
        slot,
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      return false;
    }
  }

  async tick(): Promise<TickSummary> {
    const run = async (): Promise<TickSummary> => {
      const now = this.nowFn();
      const settings = await this.loadSettings();
      const { localDate, hhmm } = formatLocalClock(now, settings.timezone);
      const slot = `${localDate}:${hhmm}`;

      let ranAutoUnlock = false;
      let ranBackup = false;
      let ranAlerts = false;

      if (settings.auto_unlock_enabled && hhmm === settings.auto_unlock_time) {
        ranAutoUnlock = await this.runWithAdvisoryLock('auto_unlock', slot, async () => {
          await runAutoUnlockJob({
            supabase: this.opts.supabase,
            logger: this.opts.logger,
          });
        });
      }

      if (settings.backup_enabled && hhmm === settings.backup_time) {
        ranBackup = await this.runWithAdvisoryLock('backup', slot, async () => {
          await runBackupJob({
            supabase: this.opts.supabase,
            emailSender: this.opts.emailSender,
            settings,
            encryptionKey: this.opts.encryptionKey,
            smtpFallback: this.opts.smtpFallback,
            bucket: this.opts.bucket,
            trigger: 'scheduled',
            now,
            logger: this.opts.logger,
          });
        });
      }

      ranAlerts = await this.runWithAdvisoryLock('alerts', slot, async () => {
        await evaluateAlertsJob({
          supabase: this.opts.supabase,
          emailSender: this.opts.emailSender,
          settings,
          encryptionKey: this.opts.encryptionKey,
          smtpFallback: this.opts.smtpFallback,
          now,
          logger: this.opts.logger,
        });
      });

      return { localDate, hhmm, ranAutoUnlock, ranBackup, ranAlerts };
    };

    const p = run();
    this.inFlight = p;
    try {
      return await p;
    } finally {
      if (this.inFlight === p) {
        this.inFlight = null;
      }
    }
  }

  start(): void {
    if (this.timer) return;
    const intervalMs = this.opts.tickIntervalMs ?? 60_000;
    this.timer = setInterval(() => {
      if (this.inFlight) return;
      void this.tick().catch((err) => {
        this.opts.logger.error('scheduler.tick_failed', {
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      });
    }, intervalMs);
  }

  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.inFlight) {
      await this.inFlight.catch(() => undefined);
    }
  }
}
