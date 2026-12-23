const REDACT_KEYS = new Set([
  'password',
  'pass',
  'smtp_pass',
  'smtp_password',
  'secret',
  'token',
  'access_token',
  'refresh_token',
  'confirmation_token',
  'authorization',
  'service_role_key',
  'encryption_key',
  'api_key',
  'apikey',
]);

function sanitize(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitize(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const lower = k.toLowerCase();
      if (
        REDACT_KEYS.has(lower) ||
        lower.includes('password') ||
        lower.includes('secret') ||
        lower.includes('token')
      ) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitize(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export interface Logger {
  info(event: string, meta?: Record<string, unknown>): void;
  warn(event: string, meta?: Record<string, unknown>): void;
  error(event: string, meta?: Record<string, unknown>): void;
}

export function createLogger(service = 'gla-canteen-worker'): Logger {
  const write = (
    level: 'info' | 'warn' | 'error',
    event: string,
    meta?: Record<string, unknown>,
  ) => {
    const entry = {
      ts: new Date().toISOString(),
      level,
      service,
      event,
      ...(meta ? (sanitize(meta) as Record<string, unknown>) : {}),
    };
    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.info(line);
    }
  };

  return {
    info: (event, meta) => write('info', event, meta),
    warn: (event, meta) => write('warn', event, meta),
    error: (event, meta) => write('error', event, meta),
  };
}
