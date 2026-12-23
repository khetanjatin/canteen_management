import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

function loadEnvFileIntoProcessEnv(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'apps/worker/.env'),
  ];
  const envPath = candidates.find((candidate) => fs.existsSync(candidate));
  if (!envPath) {
    return;
  }

  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  WORKER_TICK_INTERVAL_MS: z.coerce.number().int().min(1000).default(60_000),
  SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, 'SUPABASE_SERVICE_ROLE_KEY is required'),
  APP_SETTINGS_ENCRYPTION_KEY: z.string().optional().default(''),
  BACKUP_STORAGE_BUCKET: z.string().min(1).default('backups'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().optional().default('noreply@glacanteen.local'),
  WORKER_INSTANCE_ID: z.string().optional(),
});

export interface WorkerConfig {
  port: number;
  tickIntervalMs: number;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  appSettingsEncryptionKey: string;
  backupStorageBucket: string;
  smtpFallback: {
    host: string;
    port?: number;
    user: string;
    pass: string;
    from: string;
  };
  instanceId: string;
}

export function loadConfig(env?: NodeJS.ProcessEnv): WorkerConfig {
  if (!env) {
    loadEnvFileIntoProcessEnv();
  }
  const parsed = EnvSchema.parse(env ?? process.env);
  return {
    port: parsed.PORT,
    tickIntervalMs: parsed.WORKER_TICK_INTERVAL_MS,
    supabaseUrl: parsed.SUPABASE_URL,
    supabaseServiceRoleKey: parsed.SUPABASE_SERVICE_ROLE_KEY,
    appSettingsEncryptionKey: parsed.APP_SETTINGS_ENCRYPTION_KEY,
    backupStorageBucket: parsed.BACKUP_STORAGE_BUCKET,
    smtpFallback: {
      host: parsed.SMTP_HOST,
      port: parsed.SMTP_PORT,
      user: parsed.SMTP_USER,
      pass: parsed.SMTP_PASS,
      from: parsed.SMTP_FROM,
    },
    instanceId: parsed.WORKER_INSTANCE_ID || `worker-${crypto.randomUUID().slice(0, 8)}`,
  };
}
