import { PassThrough } from 'node:stream';
import type { AppSettingsMap, CanteenSupabaseClient, Database } from '@gla-canteen/shared';
import AdmZip from 'adm-zip';
import { ZipArchive } from 'archiver';
import { z } from 'zod';
import { resolveSmtpConfig, type EmailSender } from '../email.js';
import type { Logger } from '../logger.js';

type PublicTableName = keyof Database['public']['Tables'];

export const BACKUP_TABLES: readonly PublicTableName[] = [
  'app_settings',
  'canteens',
  'profiles',
  'categories',
  'units',
  'items',
  'stock_movements',
  'stock',
  'stock_history',
  'supplies',
  'supply_items',
  'sales',
  'sale_items',
  'shifts',
  'holidays',
  'staff',
  'staff_transfers',
  'leave_types',
  'leave_allocations',
  'attendance',
  'salary_structures',
  'statutory_rules',
  'advances',
  'payroll_runs',
  'payslips',
  'payslip_lines',
  'advance_recoveries',
  'alert_rules',
  'alerts',
  'audit_log',
  'backup_runs',
] as const;

export const BackupSnapshotSchema = z.object({
  format_version: z.number().int().positive().default(2),
  exported_at: z.string().optional(),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

export type BackupSnapshot = z.infer<typeof BackupSnapshotSchema>;

async function createZipBuffer(files: Array<{ name: string; content: Buffer }>): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const archive = new ZipArchive({ zlib: { level: 9 } });
    const stream = new PassThrough();
    const chunks: Buffer[] = [];

    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
    archive.on('error', reject);

    archive.pipe(stream);
    for (const file of files) {
      archive.append(file.content, { name: file.name });
    }
    void archive.finalize();
  });
}

export function parseBackupArchiveOrJson(buffer: Buffer, contentType?: string): BackupSnapshot {
  const isZip =
    contentType?.includes('zip') ||
    (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b);

  let jsonText: string;
  if (isZip) {
    const zip = new AdmZip(buffer);
    const entry =
      zip.getEntry('backup.json') ?? zip.getEntries().find((e) => e.entryName.endsWith('.json'));
    if (!entry) {
      throw new Error('Zip archive does not contain backup.json');
    }
    jsonText = entry.getData().toString('utf8');
  } else {
    jsonText = buffer.toString('utf8');
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(jsonText);
  } catch {
    throw new Error('Backup payload is not valid JSON');
  }

  const parsed = BackupSnapshotSchema.safeParse(parsedRaw);
  if (!parsed.success) {
    throw new Error(`Invalid backup snapshot format: ${parsed.error.message}`);
  }
  return parsed.data;
}

export interface RunBackupParams {
  supabase: CanteenSupabaseClient;
  emailSender: EmailSender;
  settings: AppSettingsMap;
  encryptionKey: string;
  smtpFallback: {
    host: string;
    port?: number;
    user: string;
    pass: string;
    from: string;
  };
  bucket: string;
  trigger: 'scheduled' | 'manual';
  triggeredBy?: string | null;
  now?: Date;
  logger: Logger;
}

export interface RunBackupResult {
  id: string;
  status: 'success' | 'failed';
  storage_path: string | null;
  size_bytes: number | null;
  row_counts: Record<string, number>;
  pruned_count: number;
  emailed: boolean;
  error?: string;
}

async function pruneOldBackups(
  supabase: CanteenSupabaseClient,
  bucket: string,
  retentionDays: number,
  now: Date,
): Promise<number> {
  const cutoffMs = now.getTime() - retentionDays * 86_400_000;
  const { data: folders, error: listErr } = await supabase.storage.from(bucket).list('', {
    limit: 1000,
  });
  if (listErr || !folders) {
    return 0;
  }

  const toDelete: string[] = [];
  for (const item of folders) {
    if (item.id === null) {
      // Date folder e.g. '2026-11-01'
      const { data: files } = await supabase.storage.from(bucket).list(item.name, { limit: 1000 });
      for (const file of files ?? []) {
        const createdAt = file.created_at ? Date.parse(file.created_at) : Date.parse(item.name);
        if (!Number.isNaN(createdAt) && createdAt < cutoffMs) {
          toDelete.push(`${item.name}/${file.name}`);
        }
      }
    } else if (item.created_at && Date.parse(item.created_at) < cutoffMs) {
      toDelete.push(item.name);
    }
  }

  if (toDelete.length === 0) {
    return 0;
  }

  await supabase.storage.from(bucket).remove(toDelete);
  return toDelete.length;
}

export async function runBackupJob(params: RunBackupParams): Promise<RunBackupResult> {
  const {
    supabase,
    emailSender,
    settings,
    encryptionKey,
    smtpFallback,
    bucket,
    trigger,
    triggeredBy = null,
    now = new Date(),
    logger,
  } = params;

  const { data: runRow, error: runInsertErr } = await supabase
    .from('backup_runs')
    .insert({
      trigger,
      status: 'running',
      started_at: now.toISOString(),
      triggered_by: triggeredBy,
    })
    .select('id')
    .single();

  if (runInsertErr || !runRow) {
    throw new Error(`Failed to record backup_runs start: ${runInsertErr?.message ?? 'unknown'}`);
  }

  const runId = runRow.id;
  const rowCounts: Record<string, number> = {};

  try {
    const tables: Record<string, unknown[]> = {};
    for (const table of BACKUP_TABLES) {
      const { data, error } = await supabase.from(table).select('*');
      if (error) {
        throw new Error(`Failed exporting table "${table}": ${error.message}`);
      }
      const rows = (data ?? []) as unknown[];
      tables[table] = rows;
      rowCounts[table] = rows.length;
    }

    const exportedAt = now.toISOString();
    const dateFolder = exportedAt.slice(0, 10);
    const stamp = exportedAt.replace(/[:.]/g, '-');
    const storagePath = `${dateFolder}/canteen-backup-${stamp}.zip`;

    const backupPayload = {
      format_version: 2,
      exported_at: exportedAt,
      tables,
    };

    const manifestPayload = {
      format_version: 2,
      exported_at: exportedAt,
      trigger,
      row_counts: rowCounts,
    };

    const zipBuffer = await createZipBuffer([
      { name: 'backup.json', content: Buffer.from(JSON.stringify(backupPayload, null, 2), 'utf8') },
      {
        name: 'manifest.json',
        content: Buffer.from(JSON.stringify(manifestPayload, null, 2), 'utf8'),
      },
    ]);

    const { error: uploadErr } = await supabase.storage
      .from(bucket)
      .upload(storagePath, zipBuffer, {
        contentType: 'application/zip',
        upsert: true,
      });
    if (uploadErr) {
      throw new Error(`Storage upload failed: ${uploadErr.message}`);
    }

    let emailed = false;
    const smtpConfig = await resolveSmtpConfig({
      supabase,
      settings,
      encryptionKey,
      fallback: smtpFallback,
    });

    if (settings.backup_recipients.length > 0 && smtpConfig.host) {
      await emailSender.send(smtpConfig, {
        to: settings.backup_recipients,
        subject: `[GLA Canteen v2] Database Backup (${dateFolder})`,
        text: `Automated ${trigger} backup completed at ${exportedAt}.\nSize: ${zipBuffer.byteLength} bytes.\n`,
        attachments: [
          {
            filename: `canteen-backup-${stamp}.zip`,
            content: zipBuffer,
            contentType: 'application/zip',
          },
        ],
      });
      emailed = true;
    }

    const prunedCount = await pruneOldBackups(
      supabase,
      bucket,
      settings.backup_retention_days,
      now,
    );

    await supabase
      .from('backup_runs')
      .update({
        status: 'success',
        storage_path: storagePath,
        size_bytes: zipBuffer.byteLength,
        row_counts: rowCounts,
        finished_at: new Date().toISOString(),
      })
      .eq('id', runId);

    logger.info('backup.succeeded', {
      run_id: runId,
      trigger,
      storage_path: storagePath,
      size_bytes: zipBuffer.byteLength,
      pruned_count: prunedCount,
      emailed,
    });

    return {
      id: runId,
      status: 'success',
      storage_path: storagePath,
      size_bytes: zipBuffer.byteLength,
      row_counts: rowCounts,
      pruned_count: prunedCount,
      emailed,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown backup error';
    await supabase
      .from('backup_runs')
      .update({
        status: 'failed',
        error: message,
        row_counts: rowCounts,
        finished_at: new Date().toISOString(),
      })
      .eq('id', runId);

    // Best-effort alert email on backup failure
    try {
      const smtpConfig = await resolveSmtpConfig({
        supabase,
        settings,
        encryptionKey,
        fallback: smtpFallback,
      });
      if (settings.backup_recipients.length > 0 && smtpConfig.host) {
        await emailSender.send(smtpConfig, {
          to: settings.backup_recipients,
          subject: `[ALERT][GLA Canteen v2] Backup Failed (${trigger})`,
          text: `Backup run ${runId} failed at ${new Date().toISOString()}.\nError: ${message}\n`,
        });
      }
    } catch (mailErr) {
      logger.warn('backup.failure_alert_email_failed', {
        run_id: runId,
        error: mailErr instanceof Error ? mailErr.message : 'email error',
      });
    }

    logger.error('backup.failed', { run_id: runId, trigger, error: message });
    throw err;
  }
}
