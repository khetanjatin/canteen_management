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

const entryArg = process.argv[1];
if (entryArg && import.meta.url === pathToFileURL(path.resolve(entryArg)).href) {
  void main().catch((err) => {
    const logger = createLogger();
    logger.error('worker.fatal', {
      error: err instanceof Error ? err.message : 'Fatal startup error',
    });
    process.exit(1);
  });
}
