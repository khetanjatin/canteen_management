import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import {
  parseSettingsRows,
  type AppSettingsMap,
  type CanteenSupabaseClient,
  type Json,
} from '@gla-canteen/shared';
import { z } from 'zod';
import { ConfirmationTokenStore, hashFingerprint } from './confirm-tokens.js';
import { resolveSmtpConfig, type EmailSender } from './email.js';
import { parseBackupArchiveOrJson, runBackupJob } from './jobs/backup.js';
import type { Logger } from './logger.js';

const MAX_BODY_BYTES = 25 * 1024 * 1024; // 25 MiB

const TestEmailBodySchema = z.object({
  recipient: z.string().email().optional(),
});

const PurgeBodySchema = z.object({
  cutoff_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'cutoff_date must be YYYY-MM-DD'),
  confirmation_token: z.string().min(1).optional(),
});

const RestoreJsonWrapperSchema = z.object({
  confirmation_token: z.string().min(1).optional(),
  backup_base64: z.string().min(1).optional(),
  payload: z.unknown().optional(),
});

const ClearRequestBodySchema = z.object({
  reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(300),
});

const ClearRequestIdBodySchema = z.object({
  request_id: z.string().uuid(),
});

const ClearExecuteBodySchema = z.object({
  request_id: z.string().uuid(),
  confirmation_token: z.string().min(1),
});

class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function readBodyBuffer(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body too large');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function requireSuperAdmin(
  req: IncomingMessage,
  supabase: CanteenSupabaseClient,
): Promise<{ id: string; username: string }> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new HttpError(401, 'Authentication required');
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    throw new HttpError(401, 'Authentication required');
  }

  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser(token);
  if (userErr || !user) {
    throw new HttpError(401, 'Invalid or expired session');
  }

  const { data: profile, error: profErr } = await supabase
    .from('profiles')
    .select('id, username, role, is_active')
    .eq('id', user.id)
    .single();

  if (profErr || !profile || !profile.is_active) {
    throw new HttpError(403, 'Account inactive or missing profile');
  }
  if (profile.role !== 'super_admin') {
    throw new HttpError(403, 'super_admin role required');
  }

  return { id: profile.id, username: profile.username };
}

async function loadSettings(supabase: CanteenSupabaseClient): Promise<AppSettingsMap> {
  const { data, error } = await supabase.from('app_settings').select('key, value');
  if (error) {
    throw new HttpError(500, `Failed loading settings: ${error.message}`);
  }
  return parseSettingsRows(data ?? []);
}

export interface WorkerHttpServerDeps {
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
  confirmTokens?: ConfirmationTokenStore;
  nowFn?: () => Date;
}

export function createWorkerHttpServer(deps: WorkerHttpServerDeps): http.Server {
  const startedAtMs = Date.now();
  const confirmTokens = deps.confirmTokens ?? new ConfirmationTokenStore();
  const nowFn = deps.nowFn ?? (() => new Date());

  return http.createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const path = (req.url ?? '/').split('?')[0] ?? '/';

    try {
      if (method === 'GET' && path === '/health') {
        sendJson(res, 200, {
          status: 'ok',
          instance_id: deps.instanceId,
          uptime_seconds: Math.floor((Date.now() - startedAtMs) / 1000),
        });
        return;
      }

      // All operational endpoints require a verified super_admin JWT
      const caller = await requireSuperAdmin(req, deps.supabase);

      if (method === 'GET' && path === '/backup/runs') {
        const { data, error } = await deps.supabase
          .from('backup_runs')
          .select('*')
          .order('started_at', { ascending: false })
          .limit(50);
        if (error) {
          throw new HttpError(500, error.message);
        }
        sendJson(res, 200, { runs: data ?? [] });
        return;
      }

      if (method === 'POST' && path === '/backup/run-now') {
        const settings = await loadSettings(deps.supabase);
        const result = await runBackupJob({
          supabase: deps.supabase,
          emailSender: deps.emailSender,
          settings,
          encryptionKey: deps.encryptionKey,
          smtpFallback: deps.smtpFallback,
          bucket: deps.bucket,
          trigger: 'manual',
          triggeredBy: caller.id,
          now: nowFn(),
          logger: deps.logger,
        });
        sendJson(res, 201, result);
        return;
      }

      if (method === 'POST' && path === '/backup/test-email') {
        const bodyBuf = await readBodyBuffer(req);
        const rawJson = bodyBuf.length > 0 ? JSON.parse(bodyBuf.toString('utf8')) : {};
        const parsed = TestEmailBodySchema.safeParse(rawJson);
        if (!parsed.success) {
          throw new HttpError(400, 'Invalid test-email payload');
        }

        const settings = await loadSettings(deps.supabase);
        const recipients = parsed.data.recipient
          ? [parsed.data.recipient]
          : settings.backup_recipients;

        if (recipients.length === 0) {
          throw new HttpError(400, 'No recipient specified and backup_recipients is empty');
        }

        const smtpConfig = await resolveSmtpConfig({
          supabase: deps.supabase,
          settings,
          encryptionKey: deps.encryptionKey,
          fallback: deps.smtpFallback,
        });

        const sent = await deps.emailSender.send(smtpConfig, {
          to: recipients,
          subject: '[GLA Canteen v2] SMTP Test Email',
          text: `SMTP test requested by ${caller.username} at ${nowFn().toISOString()}.`,
        });

        deps.logger.info('backup.test_email_sent', {
          actor: caller.id,
          recipient_count: recipients.length,
        });
        sendJson(res, 200, { ok: true, message_id: sent.messageId });
        return;
      }

      if (method === 'POST' && path === '/backup/restore') {
        const contentType = req.headers['content-type'] ?? '';
        const bodyBuf = await readBodyBuffer(req);
        if (bodyBuf.length === 0) {
          throw new HttpError(400, 'Backup payload is required');
        }

        let confirmationToken =
          typeof req.headers['x-confirmation-token'] === 'string'
            ? req.headers['x-confirmation-token'].trim()
            : undefined;
        let snapshotBuffer = bodyBuf;
        let parseContentType = contentType;

        if (contentType.includes('application/json')) {
          let rawJson: unknown;
          try {
            rawJson = JSON.parse(bodyBuf.toString('utf8'));
          } catch {
            throw new HttpError(400, 'Invalid JSON body');
          }

          const wrapped = RestoreJsonWrapperSchema.safeParse(rawJson);
          if (
            wrapped.success &&
            (wrapped.data.payload !== undefined || wrapped.data.backup_base64 !== undefined)
          ) {
            confirmationToken = wrapped.data.confirmation_token ?? confirmationToken;
            if (wrapped.data.backup_base64) {
              snapshotBuffer = Buffer.from(wrapped.data.backup_base64, 'base64');
              parseContentType = 'application/zip';
            } else {
              snapshotBuffer = Buffer.from(JSON.stringify(wrapped.data.payload), 'utf8');
            }
          }
        }

        let snapshot;
        try {
          snapshot = parseBackupArchiveOrJson(snapshotBuffer, parseContentType);
        } catch (err) {
          throw new HttpError(400, err instanceof Error ? err.message : 'Invalid backup payload');
        }

        const rowCounts: Record<string, number> = {};
        for (const [tbl, rows] of Object.entries(snapshot.tables)) {
          rowCounts[tbl] = rows.length;
        }
        const fingerprint = hashFingerprint(JSON.stringify(snapshot.tables));

        if (!confirmationToken) {
          const issued = confirmTokens.issue({
            actorId: caller.id,
            action: 'restore',
            fingerprint,
          });
          sendJson(res, 200, {
            dry_run: true,
            tables: Object.keys(snapshot.tables),
            row_counts: rowCounts,
            confirmation_token: issued.token,
            expires_at: issued.expiresAt,
          });
          return;
        }

        const ok = confirmTokens.consume({
          token: confirmationToken,
          actorId: caller.id,
          action: 'restore',
          fingerprint,
        });
        if (!ok) {
          throw new HttpError(403, 'Invalid, expired, or mismatched confirmation_token');
        }

        const { data: restored, error: restoreErr } = await deps.supabase.rpc(
          'restore_backup_snapshot',
          {
            p_payload: snapshot as unknown as Json,
            p_actor: caller.id,
          },
        );
        if (restoreErr) {
          throw new HttpError(400, `Restore failed: ${restoreErr.message}`);
        }

        deps.logger.info('backup.restored', { actor: caller.id, row_counts: rowCounts });
        sendJson(res, 200, { dry_run: false, result: restored });
        return;
      }

      if (method === 'POST' && path === '/purge') {
        const bodyBuf = await readBodyBuffer(req);
        let rawJson: unknown;
        try {
          rawJson = JSON.parse(bodyBuf.toString('utf8'));
        } catch {
          throw new HttpError(400, 'Invalid JSON body');
        }

        const parsed = PurgeBodySchema.safeParse(rawJson);
        if (!parsed.success) {
          throw new HttpError(400, 'Invalid purge payload');
        }

        const { cutoff_date, confirmation_token } = parsed.data;
        const fingerprint = hashFingerprint(cutoff_date);

        if (!confirmation_token) {
          const { data: preview, error: prevErr } = await deps.supabase.rpc(
            'preview_purge_old_data',
            { p_cutoff_date: cutoff_date },
          );
          if (prevErr) {
            throw new HttpError(400, prevErr.message);
          }

          const issued = confirmTokens.issue({
            actorId: caller.id,
            action: 'purge',
            fingerprint,
          });
          sendJson(res, 200, {
            dry_run: true,
            preview,
            confirmation_token: issued.token,
            expires_at: issued.expiresAt,
          });
          return;
        }

        const ok = confirmTokens.consume({
          token: confirmation_token,
          actorId: caller.id,
          action: 'purge',
          fingerprint,
        });
        if (!ok) {
          throw new HttpError(403, 'Invalid, expired, or mismatched confirmation_token');
        }

        const { data: purged, error: purgeErr } = await deps.supabase.rpc('purge_old_data', {
          p_cutoff_date: cutoff_date,
          p_actor: caller.id,
        });
        if (purgeErr) {
          throw new HttpError(400, `Purge failed: ${purgeErr.message}`);
        }

        deps.logger.info('data.purged', { actor: caller.id, cutoff_date });
        sendJson(res, 200, { dry_run: false, purged });
        return;
      }

      if (method === 'GET' && path === '/backup/download') {
        const reqUrl = new URL(req.url ?? '/backup/download', 'http://127.0.0.1');
        const runId = reqUrl.searchParams.get('runId');

        let runQuery = deps.supabase
          .from('backup_runs')
          .select('id, storage_path, status')
          .eq('status', 'success')
          .not('storage_path', 'is', null);

        runQuery = runId
          ? runQuery.eq('id', runId)
          : runQuery.order('started_at', { ascending: false }).limit(1);

        const { data: runRow, error: runErr } = await runQuery.maybeSingle();
        if (runErr) {
          throw new HttpError(500, runErr.message);
        }
        if (!runRow || !runRow.storage_path) {
          throw new HttpError(404, 'No downloadable backup archive found');
        }

        const { data: blob, error: dlErr } = await deps.supabase.storage
          .from(deps.bucket)
          .download(runRow.storage_path);
        if (dlErr || !blob) {
          throw new HttpError(404, dlErr?.message ?? 'Backup archive missing from storage');
        }

        const buffer = Buffer.from(await blob.arrayBuffer());
        const filename = runRow.storage_path.split('/').pop() ?? 'backup.zip';
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Length': buffer.byteLength,
          'Content-Disposition': `attachment; filename="${filename}"`,
        });
        res.end(buffer);
        return;
      }

      if (method === 'POST' && path === '/clear-all/request') {
        const bodyBuf = await readBodyBuffer(req);
        let rawJson: unknown;
        try {
          rawJson = JSON.parse(bodyBuf.toString('utf8'));
        } catch {
          throw new HttpError(400, 'Invalid JSON body');
        }
        const parsed = ClearRequestBodySchema.safeParse(rawJson);
        if (!parsed.success) {
          throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Invalid clear request');
        }

        const settings = await loadSettings(deps.supabase);
        const requireSecond = settings.require_second_super_admin_for_clear;

        const { data: dryRunCounts, error: prevErr } =
          await deps.supabase.rpc('preview_clear_all_data');
        if (prevErr) {
          throw new HttpError(500, prevErr.message);
        }

        const expiresAt = new Date(nowFn().getTime() + 15 * 60_000).toISOString();
        const initialStatus = requireSecond ? 'pending_approval' : 'approved';

        const { data: reqRow, error: insErr } = await deps.supabase
          .from('clear_data_requests')
          .insert({
            requested_by: caller.id,
            status: initialStatus,
            require_second_admin: requireSecond,
            reason: parsed.data.reason,
            dry_run_counts: (dryRunCounts ?? {}) as NonNullable<Json>,
            expires_at: expiresAt,
          })
          .select('*')
          .single();

        if (insErr || !reqRow) {
          throw new HttpError(400, insErr?.message ?? 'Unable to create clear-all request');
        }

        let confirmationToken: string | undefined;
        let tokenExpiresAt: string | undefined;
        if (!requireSecond) {
          const issued = confirmTokens.issue({
            actorId: caller.id,
            action: 'clear_all',
            fingerprint: hashFingerprint(reqRow.id),
          });
          confirmationToken = issued.token;
          tokenExpiresAt = issued.expiresAt;
        }

        deps.logger.info('clear_all.requested', {
          request_id: reqRow.id,
          actor: caller.id,
          require_second_admin: requireSecond,
        });
        sendJson(res, 201, {
          request: reqRow,
          confirmation_token: confirmationToken,
          token_expires_at: tokenExpiresAt,
        });
        return;
      }

      if (method === 'POST' && path === '/clear-all/approve') {
        const bodyBuf = await readBodyBuffer(req);
        let rawJson: unknown;
        try {
          rawJson = JSON.parse(bodyBuf.toString('utf8'));
        } catch {
          throw new HttpError(400, 'Invalid JSON body');
        }
        const parsed = ClearRequestIdBodySchema.safeParse(rawJson);
        if (!parsed.success) {
          throw new HttpError(400, 'Invalid request_id');
        }

        const { data: existing, error: fetchErr } = await deps.supabase
          .from('clear_data_requests')
          .select('*')
          .eq('id', parsed.data.request_id)
          .single();

        if (fetchErr || !existing) {
          throw new HttpError(404, 'Clear request not found');
        }
        if (existing.requested_by === caller.id) {
          throw new HttpError(403, 'A second distinct super_admin must approve this request');
        }
        if (existing.status !== 'pending_approval') {
          throw new HttpError(400, `Request status is ${existing.status}`);
        }
        if (new Date(existing.expires_at).getTime() <= nowFn().getTime()) {
          await deps.supabase
            .from('clear_data_requests')
            .update({ status: 'expired' })
            .eq('id', existing.id);
          throw new HttpError(400, 'Request has expired');
        }

        const { data: updated, error: updErr } = await deps.supabase
          .from('clear_data_requests')
          .update({
            approved_by: caller.id,
            approved_at: nowFn().toISOString(),
            status: 'approved',
          })
          .eq('id', existing.id)
          .select('*')
          .single();

        if (updErr || !updated) {
          throw new HttpError(400, updErr?.message ?? 'Failed approving request');
        }

        deps.logger.info('clear_all.approved', {
          request_id: updated.id,
          approved_by: caller.id,
        });
        sendJson(res, 200, { request: updated });
        return;
      }

      if (method === 'POST' && path === '/clear-all/issue-token') {
        const bodyBuf = await readBodyBuffer(req);
        let rawJson: unknown;
        try {
          rawJson = JSON.parse(bodyBuf.toString('utf8'));
        } catch {
          throw new HttpError(400, 'Invalid JSON body');
        }
        const parsed = ClearRequestIdBodySchema.safeParse(rawJson);
        if (!parsed.success) {
          throw new HttpError(400, 'Invalid request_id');
        }

        const settings = await loadSettings(deps.supabase);
        const { data: existing, error: fetchErr } = await deps.supabase
          .from('clear_data_requests')
          .select('*')
          .eq('id', parsed.data.request_id)
          .single();

        if (fetchErr || !existing) {
          throw new HttpError(404, 'Clear request not found');
        }
        if (existing.status !== 'approved') {
          throw new HttpError(403, 'Request must be approved before issuing confirmation token');
        }
        if (
          (existing.require_second_admin || settings.require_second_super_admin_for_clear) &&
          (!existing.approved_by || existing.approved_by === existing.requested_by)
        ) {
          throw new HttpError(403, 'Second super_admin approval is required');
        }
        if (new Date(existing.expires_at).getTime() <= nowFn().getTime()) {
          await deps.supabase
            .from('clear_data_requests')
            .update({ status: 'expired' })
            .eq('id', existing.id);
          throw new HttpError(400, 'Request has expired');
        }

        const issued = confirmTokens.issue({
          actorId: caller.id,
          action: 'clear_all',
          fingerprint: hashFingerprint(existing.id),
        });
        sendJson(res, 200, {
          request_id: existing.id,
          confirmation_token: issued.token,
          token_expires_at: issued.expiresAt,
        });
        return;
      }

      if (method === 'POST' && path === '/clear-all/execute') {
        const bodyBuf = await readBodyBuffer(req);
        let rawJson: unknown;
        try {
          rawJson = JSON.parse(bodyBuf.toString('utf8'));
        } catch {
          throw new HttpError(400, 'Invalid JSON body');
        }
        const parsed = ClearExecuteBodySchema.safeParse(rawJson);
        if (!parsed.success) {
          throw new HttpError(400, 'request_id and confirmation_token are required');
        }

        const ok = confirmTokens.consume({
          token: parsed.data.confirmation_token,
          actorId: caller.id,
          action: 'clear_all',
          fingerprint: hashFingerprint(parsed.data.request_id),
        });
        if (!ok) {
          throw new HttpError(403, 'Invalid, expired, or mismatched confirmation_token');
        }

        const { data: cleared, error: clearErr } = await deps.supabase.rpc(
          'execute_clear_all_data',
          {
            p_request_id: parsed.data.request_id,
            p_actor: caller.id,
          },
        );
        if (clearErr) {
          throw new HttpError(403, clearErr.message);
        }

        deps.logger.warn('data.cleared_all', {
          request_id: parsed.data.request_id,
          actor: caller.id,
        });
        sendJson(res, 200, { ok: true, result: cleared });
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.message });
        return;
      }
      const msg = err instanceof Error ? err.message : 'Internal server error';
      deps.logger.error('http.error', { method, path, error: msg });
      sendJson(res, 500, { error: msg });
    }
  });
}
