import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { PassThrough } from 'node:stream';
import type { CanteenSupabaseClient } from '@gla-canteen/shared';
import { ZipArchive } from 'archiver';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EmailSender } from './email.js';
import { parseBackupArchiveOrJson } from './jobs/backup.js';
import { createLogger, type Logger } from './logger.js';
import { createWorkerHttpServer } from './server.js';

function createSilentLogger(): Logger {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

async function makeZip(jsonObj: unknown): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const archive = new ZipArchive({ zlib: { level: 9 } });
    const stream = new PassThrough();
    const chunks: Buffer[] = [];
    stream.on('data', (c: Buffer) => chunks.push(c));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
    archive.on('error', reject);
    archive.pipe(stream);
    archive.append(Buffer.from(JSON.stringify(jsonObj), 'utf8'), { name: 'backup.json' });
    void archive.finalize();
  });
}

function createFakeServerSupabase() {
  const rpcCalls: Array<{ fn: string; args: unknown }> = [];
  let secondAdminSetting = true;
  const clearRequests = new Map<
    string,
    {
      id: string;
      requested_by: string;
      approved_by: string | null;
      status: string;
      require_second_admin: boolean;
      reason: string;
      dry_run_counts: Record<string, number>;
      expires_at: string;
      approved_at: string | null;
    }
  >();

  const supabase = {
    auth: {
      getUser: async (token: string) => {
        if (token === 'sup-token') {
          return { data: { user: { id: 'sup-1' } }, error: null };
        }
        if (token === 'sup2-token') {
          return { data: { user: { id: 'sup-2' } }, error: null };
        }
        if (token === 'mgr-token') {
          return { data: { user: { id: 'mgr-1' } }, error: null };
        }
        return { data: { user: null }, error: { message: 'invalid' } };
      },
    },
    from(table: string) {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              single: async () => {
                if (val === 'sup-1') {
                  return {
                    data: { id: 'sup-1', username: 'sup', role: 'super_admin', is_active: true },
                    error: null,
                  };
                }
                if (val === 'sup-2') {
                  return {
                    data: { id: 'sup-2', username: 'sup2', role: 'super_admin', is_active: true },
                    error: null,
                  };
                }
                if (val === 'mgr-1') {
                  return {
                    data: { id: 'mgr-1', username: 'mgr', role: 'manager', is_active: true },
                    error: null,
                  };
                }
                return { data: null, error: { message: 'missing' } };
              },
            }),
          }),
        };
      }
      if (table === 'app_settings') {
        return {
          select: async () => ({
            data: [
              { key: 'smtp_host', value: 'smtp.mock.local' },
              { key: 'smtp_port', value: 587 },
              { key: 'smtp_user', value: 'bot' },
              { key: 'backup_recipients', value: ['ops@gla.ac.in'] },
              { key: 'require_second_super_admin_for_clear', value: secondAdminSetting },
            ],
            error: null,
          }),
        };
      }
      if (table === 'clear_data_requests') {
        return {
          insert: (row: {
            requested_by: string;
            status: string;
            require_second_admin: boolean;
            reason: string;
            dry_run_counts: Record<string, number>;
            expires_at: string;
          }) => ({
            select: () => ({
              single: async () => {
                const id = `11111111-1111-4111-8111-00000000000${clearRequests.size + 1}`;
                const record = {
                  id,
                  ...row,
                  approved_by: null,
                  approved_at: null,
                };
                clearRequests.set(id, record);
                return { data: record, error: null };
              },
            }),
          }),
          select: () => ({
            eq: (_col: string, id: string) => ({
              single: async () => ({
                data: clearRequests.get(id) ?? null,
                error: clearRequests.has(id) ? null : { message: 'not found' },
              }),
            }),
          }),
          update: (patch: { approved_by?: string; approved_at?: string; status?: string }) => ({
            eq: (_col: string, id: string) => ({
              select: () => ({
                single: async () => {
                  const prev = clearRequests.get(id);
                  if (!prev) return { data: null, error: { message: 'not found' } };
                  const next = { ...prev, ...patch };
                  clearRequests.set(id, next);
                  return { data: next, error: null };
                },
              }),
            }),
          }),
        };
      }
      if (table === 'backup_runs') {
        return {
          select: () => ({
            eq: (_c: string, _v: string) => ({
              not: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({
                      data: {
                        id: 'run-1',
                        storage_path: '2026-12-20/backup.zip',
                        status: 'success',
                      },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
            order: () => ({
              limit: async () => ({
                data: [{ id: 'run-1', status: 'success', trigger: 'manual' }],
                error: null,
              }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: 'run-2' }, error: null }),
            }),
          }),
          update: () => ({
            eq: async () => ({ data: null, error: null }),
          }),
        };
      }
      return {
        select: async () => ({ data: [], error: null }),
      };
    },
    storage: {
      from: () => ({
        upload: async (path: string) => ({ data: { path }, error: null }),
        list: async () => ({ data: [], error: null }),
        remove: async () => ({ data: [], error: null }),
        download: async () => ({
          data: new Blob([Buffer.from('PK-zip-bytes')]),
          error: null,
        }),
      }),
    },
    rpc: async (fn: string, args: unknown) => {
      rpcCalls.push({ fn, args });
      if (fn === 'get_decrypted_secret_setting') {
        return { data: 'secret-pass', error: null };
      }
      if (fn === 'preview_purge_old_data') {
        return { data: { stock_movements: 12, audit_log: 5 }, error: null };
      }
      if (fn === 'purge_old_data') {
        return { data: { stock_movements: 12, audit_log: 5 }, error: null };
      }
      if (fn === 'restore_backup_snapshot') {
        return { data: { restored: { canteens: 1 } }, error: null };
      }
      if (fn === 'preview_clear_all_data') {
        return { data: { sales: 5, stock: 10 }, error: null };
      }
      if (fn === 'execute_clear_all_data') {
        return {
          data: {
            request_id: (args as { p_request_id: string }).p_request_id,
            deleted: { sales: 5 },
          },
          error: null,
        };
      }
      return { data: null, error: null };
    },
  } as unknown as CanteenSupabaseClient;

  return {
    supabase,
    rpcCalls,
    setSecondAdminSetting: (val: boolean) => {
      secondAdminSetting = val;
    },
  };
}

describe('Worker HTTP endpoints, confirmation tokens, zip parser, and logger', () => {
  let server: http.Server | null = null;

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    vi.restoreAllMocks();
  });

  it('redacts secret fields in structured logger', () => {
    const spy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const logger = createLogger();
    logger.info('smtp.configured', {
      smtp_host: 'smtp.gla.ac.in',
      smtp_password: 'super-secret-password',
      confirmation_token: 'tok-123',
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const logged = spy.mock.calls[0]![0] as string;
    expect(logged).toContain('smtp.gla.ac.in');
    expect(logged).not.toContain('super-secret-password');
    expect(logged).not.toContain('tok-123');
    expect(logged).toContain('[REDACTED]');
  });

  it('parses backup zip archives generated with archiver', async () => {
    const zip = await makeZip({
      format_version: 2,
      tables: { canteens: [{ id: '1', name: 'Main' }] },
    });
    const parsed = parseBackupArchiveOrJson(zip, 'application/zip');
    expect(parsed.tables.canteens).toHaveLength(1);
  });

  it('enforces super_admin auth and dry-run/confirmation-token flows on HTTP endpoints', async () => {
    const { supabase, rpcCalls } = createFakeServerSupabase();
    const sentEmails: string[] = [];
    const emailSender: EmailSender = {
      send: async (_cfg, msg) => {
        sentEmails.push(msg.subject);
        return { messageId: 'mock-email-1' };
      },
    };

    server = createWorkerHttpServer({
      supabase,
      emailSender,
      encryptionKey: 'enc',
      bucket: 'backups',
      smtpFallback: { host: '', user: '', pass: '', from: 'bot@gla.ac.in' },
      instanceId: 'worker-test',
      logger: createSilentLogger(),
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    // Health check works unauthenticated
    const health = await fetch(`${base}/health`);
    expect(health.status).toBe(200);

    // Non-super_admin rejected
    expect((await fetch(`${base}/backup/runs`)).status).toBe(401);
    expect(
      (
        await fetch(`${base}/backup/runs`, {
          headers: { Authorization: 'Bearer mgr-token' },
        })
      ).status,
    ).toBe(403);

    // super_admin GET /backup/runs, POST /backup/test-email, POST /backup/run-now
    expect(
      (
        await fetch(`${base}/backup/runs`, {
          headers: { Authorization: 'Bearer sup-token' },
        })
      ).status,
    ).toBe(200);

    const testEmailRes = await fetch(`${base}/backup/test-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer sup-token',
      },
      body: JSON.stringify({}),
    });
    expect(testEmailRes.status).toBe(200);
    expect(sentEmails).toContain('[GLA Canteen v2] SMTP Test Email');

    const runNowRes = await fetch(`${base}/backup/run-now`, {
      method: 'POST',
      headers: { Authorization: 'Bearer sup-token' },
    });
    expect(runNowRes.status).toBe(201);

    // Purge dry-run -> confirmation token -> execute (and single-use enforcement)
    const purgeDry = await fetch(`${base}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup-token' },
      body: JSON.stringify({ cutoff_date: '2026-01-01' }),
    });
    const purgeDryJson = (await purgeDry.json()) as {
      dry_run: boolean;
      confirmation_token: string;
    };
    expect(purgeDry.status).toBe(200);
    expect(purgeDryJson.dry_run).toBe(true);

    // Mismatched cutoff_date with token fails 403
    const purgeMismatch = await fetch(`${base}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup-token' },
      body: JSON.stringify({
        cutoff_date: '2026-02-01',
        confirmation_token: purgeDryJson.confirmation_token,
      }),
    });
    expect(purgeMismatch.status).toBe(403);

    // Matching cutoff_date succeeds
    const purgeExec = await fetch(`${base}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup-token' },
      body: JSON.stringify({
        cutoff_date: '2026-01-01',
        confirmation_token: purgeDryJson.confirmation_token,
      }),
    });
    expect(purgeExec.status).toBe(200);
    expect(rpcCalls.some((c) => c.fn === 'purge_old_data')).toBe(true);

    // Reusing same token fails 403
    const purgeReplay = await fetch(`${base}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup-token' },
      body: JSON.stringify({
        cutoff_date: '2026-01-01',
        confirmation_token: purgeDryJson.confirmation_token,
      }),
    });
    expect(purgeReplay.status).toBe(403);

    // Restore dry-run -> confirmation token -> execute
    const snapshot = { format_version: 2, tables: { canteens: [{ id: '1', name: 'Main' }] } };
    const restoreDry = await fetch(`${base}/backup/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup-token' },
      body: JSON.stringify({ payload: snapshot }),
    });
    const restoreDryJson = (await restoreDry.json()) as {
      dry_run: boolean;
      confirmation_token: string;
    };
    expect(restoreDry.status).toBe(200);
    expect(restoreDryJson.dry_run).toBe(true);

    const restoreExec = await fetch(`${base}/backup/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup-token' },
      body: JSON.stringify({
        payload: snapshot,
        confirmation_token: restoreDryJson.confirmation_token,
      }),
    });
    expect(restoreExec.status).toBe(200);
    expect(rpcCalls.some((c) => c.fn === 'restore_backup_snapshot')).toBe(true);

    // Download latest backup zip
    const dlRes = await fetch(`${base}/backup/download`, {
      headers: { Authorization: 'Bearer sup-token' },
    });
    expect(dlRes.status).toBe(200);
    expect(await dlRes.text()).toBe('PK-zip-bytes');

    // Clear-all-data requires second super_admin approval when enabled, then one-time token
    const reqRes = await fetch(`${base}/clear-all/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup-token' },
      body: JSON.stringify({ reason: 'Pre-launch reset' }),
    });
    expect(reqRes.status).toBe(201);
    const reqJson = (await reqRes.json()) as {
      request: { id: string; status: string };
      confirmation_token?: string;
    };
    expect(reqJson.request.status).toBe('pending_approval');
    expect(reqJson.confirmation_token).toBeUndefined();

    // Same super_admin cannot self-approve
    expect(
      (
        await fetch(`${base}/clear-all/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup-token' },
          body: JSON.stringify({ request_id: reqJson.request.id }),
        })
      ).status,
    ).toBe(403);

    // Cannot issue token before approval
    expect(
      (
        await fetch(`${base}/clear-all/issue-token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup-token' },
          body: JSON.stringify({ request_id: reqJson.request.id }),
        })
      ).status,
    ).toBe(403);

    // Second super_admin approves -> issue token -> execute
    expect(
      (
        await fetch(`${base}/clear-all/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup2-token' },
          body: JSON.stringify({ request_id: reqJson.request.id }),
        })
      ).status,
    ).toBe(200);

    const tokenRes = await fetch(`${base}/clear-all/issue-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup-token' },
      body: JSON.stringify({ request_id: reqJson.request.id }),
    });
    expect(tokenRes.status).toBe(200);
    const tokenJson = (await tokenRes.json()) as { confirmation_token: string };

    const clearExec = await fetch(`${base}/clear-all/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer sup-token' },
      body: JSON.stringify({
        request_id: reqJson.request.id,
        confirmation_token: tokenJson.confirmation_token,
      }),
    });
    expect(clearExec.status).toBe(200);
    expect(rpcCalls.some((c) => c.fn === 'execute_clear_all_data')).toBe(true);
  });
});
