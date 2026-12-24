import { resolveAuthJwtSecret } from '@gla-canteen/db';

export interface ServerSettingsEnv {
  workerUrl: string;
  encryptionKey: string;
}

export function getDatabaseUrl(): string {
  const dsn = process.env.DATABASE_URL?.trim() ?? '';
  if (!dsn) {
    throw new Error('Missing DATABASE_URL environment variable');
  }
  return dsn;
}

export function getAuthJwtSecret(): string {
  return resolveAuthJwtSecret(process.env);
}

export function getServerSettingsEnv(): ServerSettingsEnv {
  return {
    workerUrl: (process.env.WORKER_URL?.trim() || 'http://127.0.0.1:4000').replace(/\/+$/, ''),
    encryptionKey: process.env.APP_SETTINGS_ENCRYPTION_KEY?.trim() ?? '',
  };
}
