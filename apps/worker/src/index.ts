import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createPgPool, createPgServiceClient } from '@gla-canteen/db';
import { APP_NAME } from '@gla-canteen/shared';
import { loadConfig } from './config.js';
import { createNodemailerEmailSender } from './email.js';
import { createLogger } from './logger.js';
import { WorkerScheduler } from './scheduler.js';
import { createWorkerHttpServer } from './server.js';

export function getWorkerStatus(): string {
  return `${APP_NAME} worker ready`;
}

async function main(): Promise<void> {
  const logger = createLogger();
  const config = loadConfig();

  const pool = createPgPool(config.databaseUrl);
  const db = createPgServiceClient(pool);
  const emailSender = createNodemailerEmailSender();

  const scheduler = new WorkerScheduler({
    db,
    emailSender,
    encryptionKey: config.appSettingsEncryptionKey,
    backupDir: config.backupDir,
    smtpFallback: config.smtpFallback,
    instanceId: config.instanceId,
    logger,
    tickIntervalMs: config.tickIntervalMs,
  });

  const server = createWorkerHttpServer({
    db,
    authJwtSecret: config.authJwtSecret,
    emailSender,
    encryptionKey: config.appSettingsEncryptionKey,
    backupDir: config.backupDir,
    smtpFallback: config.smtpFallback,
    instanceId: config.instanceId,
    logger,
  });

  await new Promise<void>((resolve) => {
    server.listen(config.port, () => resolve());
  });
  scheduler.start();

  logger.info('worker.started', {
    port: config.port,
    instance_id: config.instanceId,
    tick_interval_ms: config.tickIntervalMs,
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('worker.shutting_down', { signal });

    await scheduler.stop();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await pool.end().catch(() => {});

    logger.info('worker.stopped');
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

function isDirectEntry(): boolean {
  const candidates = [process.argv[1], process.env.pm_exec_path].filter(
    (item): item is string => typeof item === 'string' && item.length > 0,
  );
  const selfUrl = pathToFileURL(
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')),
  ).href;
  const selfHref = import.meta.url;

  return candidates.some((candidate) => {
    const resolvedHref = pathToFileURL(path.resolve(candidate)).href;
    if (process.platform === 'win32') {
      return (
        resolvedHref.toLowerCase() === selfHref.toLowerCase() ||
        resolvedHref.toLowerCase() === selfUrl.toLowerCase()
      );
    }
    return resolvedHref === selfHref || resolvedHref === selfUrl;
  });
}

if (isDirectEntry()) {
  void main().catch((err) => {
    const logger = createLogger();
    logger.error('worker.fatal', {
      error: err instanceof Error ? err.message : 'Fatal startup error',
    });
    process.exit(1);
  });
}
