import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { signAuthToken } from '@gla-canteen/db';
import type { CanteenDbClient } from '@gla-canteen/shared';
import { ZipArchive } from 'archiver';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EmailSender } from './email.js';
import { parseBackupArchiveOrJson } from './jobs/backup.js';
import { createLogger, type Logger } from './logger.js';
import { createWorkerHttpServer } from './server.js';

const TEST_JWT_SECRET = '0123456789abcdef0123456789abcdef_worker_test';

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

function createFakeServerDb() {
  const rpcCalls: Array<{ fn: string; args: unknown }> = [];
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
  let latestStoragePath: string | null = '2026-12-21/latest.zip';

  const db = {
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
              { key: 'require_second_super_admin_for_clear', value: true },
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
                const created = {
                  id: '99999999-0000-4000-8000-000000000001',
                  ...row,
                  approved_by: null,
                  approved_at: null,
                };
                clearRequests.set(created.id, created);
                return { data: created, error: null };
              },
            }),
          }),
          select: () => ({
            eq: (_col: string, id: string) => ({
              single: async () => {
                const found = clearRequests.get(id);
                return found
                  ? { data: found, error: null }
                  : { data: null, error: { message: 'missing' } };
              },
            }),
          }),
          update: (patch: Record<string, unknown>) => ({
            eq: (_col: string, id: string) => {
              const found = clearRequests.get(id);
              if (found) {
                Object.assign(found, patch);
              }
              return {
                select: () => ({
                  single: async () => ({ data: found ?? null, error: null }),
                }),
              };
            },
          }),
        };
      }
      if (table === 'backup_runs') {
        return {
          select: () => ({
            eq: () => ({
              not: () => ({
                order: () => ({
                  limit: () => ({
                    maybeSingle: async () => ({
                      data: latestStoragePath
                        ? { id: 'run-latest', storage_path: latestStoragePath, status: 'success' }
                        : null,
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
            order: () => ({
              limit: async () => ({ data: [], error: null }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: 'run-new' }, error: null }),
            }),
          }),
          update: (patch: { storage_path?: string }) => {
            if (patch.storage_path) {
              latestStoragePath = patch.storage_path;
            }
            return {
              eq: async () => ({ data: null, error: null }),
            };
          },
        };
      }
      return {
        select: async () => ({ data: [], error: null }),
      };
    },
    rpc: async (fn: string, args: unknown) => {
      rpcCalls.push({ fn, args });
      if (fn === 'get_decrypted_secret_setting') {
        return { data: 'mock-pass', error: null };
      }
      if (fn === 'preview_purge_old_data') {
        return { data: { attendance: 5, alerts: 2 }, error: null };
      }
      if (fn === 'purge_old_data') {
        return { data: { attendance: 5, alerts: 2 }, error: null };
      }
      if (fn === 'restore_backup_snapshot') {
        return { data: { restored: { canteens: 1 } }, error: null };
      }
      if (fn === 'preview_clear_all_data') {
        return { data: { sales: 3, attendance: 12 }, error: null };
      }
      if (fn === 'execute_clear_all_data') {
        return { data: { cleared: { sales: 3, attendance: 12 } }, error: null };
      }
      return { data: null, error: null };
    },
  } as unknown as CanteenDbClient;

  return { db, rpcCalls };
}

describe('Worker HTTP server', () => {
  let server: http.Server | null = null;
  let backupDir: string | null = null;

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    if (backupDir) {
      await fs.rm(backupDir, { recursive: true, force: true }).catch(() => {});
      backupDir = null;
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

  it('enforces super_admin JWT auth and dry-run/confirmation-token flows on HTTP endpoints', async () => {
    backupDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gla-worker-http-'));
    await fs.mkdir(path.join(backupDir, '2026-12-21'), { recursive: true });
    await fs.writeFile(path.join(backupDir, '2026-12-21', 'latest.zip'), 'PK-zip-bytes');

    const supToken = signAuthToken(
      { sub: 'sup-1', role: 'super_admin', type: 'access' },
      TEST_JWT_SECRET,
      3600,
    ).token;
    const sup2Token = signAuthToken(
      { sub: 'sup-2', role: 'super_admin', type: 'access' },
      TEST_JWT_SECRET,
      3600,
    ).token;
    const mgrToken = signAuthToken(
      { sub: 'mgr-1', role: 'manager', type: 'access' },
      TEST_JWT_SECRET,
      3600,
    ).token;

    const { db, rpcCalls } = createFakeServerDb();
    const sentEmails: string[] = [];
    const emailSender: EmailSender = {
      send: async (_cfg, msg) => {
        sentEmails.push(msg.subject);
        return { messageId: 'mock-email-1' };
      },
    };

    server = createWorkerHttpServer({
      db,
      authJwtSecret: TEST_JWT_SECRET,
      emailSender,
      encryptionKey: 'enc',
      backupDir,
      smtpFallback: { host: '', user: '', pass: '', from: 'bot@gla.ac.in' },
      instanceId: 'worker-test',
      logger: createSilentLogger(),
    });

    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    const health = await fetch(`${base}/health`);
    expect(health.status).toBe(200);

    expect((await fetch(`${base}/backup/runs`)).status).toBe(401);
    expect(
      (
        await fetch(`${base}/backup/runs`, {
          headers: { Authorization: `Bearer ${mgrToken}` },
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await fetch(`${base}/backup/runs`, {
          headers: { Authorization: `Bearer ${supToken}` },
        })
      ).status,
    ).toBe(200);

    const testEmailRes = await fetch(`${base}/backup/test-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${supToken}`,
      },
      body: JSON.stringify({}),
    });
    expect(testEmailRes.status).toBe(200);
    expect(sentEmails).toContain('[GLA Canteen v2] SMTP Test Email');

    const runNowRes = await fetch(`${base}/backup/run-now`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${supToken}` },
    });
    expect(runNowRes.status).toBe(201);

    const purgeDry = await fetch(`${base}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supToken}` },
      body: JSON.stringify({ cutoff_date: '2026-01-01' }),
    });
    const purgeDryJson = (await purgeDry.json()) as {
      dry_run: boolean;
      confirmation_token: string;
    };
    expect(purgeDry.status).toBe(200);
    expect(purgeDryJson.dry_run).toBe(true);

    const purgeMismatch = await fetch(`${base}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supToken}` },
      body: JSON.stringify({
        cutoff_date: '2026-02-01',
        confirmation_token: purgeDryJson.confirmation_token,
      }),
    });
    expect(purgeMismatch.status).toBe(403);

    const purgeExec = await fetch(`${base}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supToken}` },
      body: JSON.stringify({
        cutoff_date: '2026-01-01',
        confirmation_token: purgeDryJson.confirmation_token,
      }),
    });
    expect(purgeExec.status).toBe(200);
    expect(rpcCalls.some((c) => c.fn === 'purge_old_data')).toBe(true);

    const purgeReplay = await fetch(`${base}/purge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supToken}` },
      body: JSON.stringify({
        cutoff_date: '2026-01-01',
        confirmation_token: purgeDryJson.confirmation_token,
      }),
    });
    expect(purgeReplay.status).toBe(403);

    const snapshot = { format_version: 2, tables: { canteens: [{ id: '1', name: 'Main' }] } };
    const restoreDry = await fetch(`${base}/backup/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supToken}` },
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
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supToken}` },
      body: JSON.stringify({
        payload: snapshot,
        confirmation_token: restoreDryJson.confirmation_token,
      }),
    });
    expect(restoreExec.status).toBe(200);
    expect(rpcCalls.some((c) => c.fn === 'restore_backup_snapshot')).toBe(true);

    const dlRes = await fetch(`${base}/backup/download`, {
      headers: { Authorization: `Bearer ${supToken}` },
    });
    expect(dlRes.status).toBe(200);
    expect((await dlRes.arrayBuffer()).byteLength).toBeGreaterThan(0);

    const reqRes = await fetch(`${base}/clear-all/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supToken}` },
      body: JSON.stringify({ reason: 'Pre-launch reset' }),
    });
    expect(reqRes.status).toBe(201);
    const reqJson = (await reqRes.json()) as {
      request: { id: string; status: string };
      confirmation_token?: string;
    };
    expect(reqJson.request.status).toBe('pending_approval');
    expect(reqJson.confirmation_token).toBeUndefined();

    expect(
      (
        await fetch(`${base}/clear-all/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supToken}` },
          body: JSON.stringify({ request_id: reqJson.request.id }),
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await fetch(`${base}/clear-all/issue-token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supToken}` },
          body: JSON.stringify({ request_id: reqJson.request.id }),
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await fetch(`${base}/clear-all/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sup2Token}` },
          body: JSON.stringify({ request_id: reqJson.request.id }),
        })
      ).status,
    ).toBe(200);

    const tokenRes = await fetch(`${base}/clear-all/issue-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supToken}` },
      body: JSON.stringify({ request_id: reqJson.request.id }),
    });
    expect(tokenRes.status).toBe(200);
    const tokenJson = (await tokenRes.json()) as { confirmation_token: string };

    const clearExec = await fetch(`${base}/clear-all/execute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supToken}` },
      body: JSON.stringify({
        request_id: reqJson.request.id,
        confirmation_token: tokenJson.confirmation_token,
      }),
    });
    expect(clearExec.status).toBe(200);
    expect(rpcCalls.some((c) => c.fn === 'execute_clear_all_data')).toBe(true);
  });
});
