import pg, { type Pool, type PoolClient, type PoolConfig } from 'pg';

let typesConfigured = false;

export function configurePgTypeParsers(): void {
  if (typesConfigured) {
    return;
  }
  typesConfigured = true;

  // Return DATE (OID 1082) as raw YYYY-MM-DD strings instead of local-TZ JS Dates
  pg.types.setTypeParser(1082, (val: string) => val);
  // Return TIMESTAMP (OID 1114) and TIMESTAMPTZ (OID 1184) as ISO-8601 strings instead of JS Date objects
  pg.types.setTypeParser(1114, (val: string) => (val.includes('T') ? val : val.replace(' ', 'T')));
  pg.types.setTypeParser(1184, (val: string) => {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? val : new Date(ms).toISOString();
  });
  // Parse NUMERIC/DECIMAL (OID 1700) to JS numbers matching PostgREST JSON output
  pg.types.setTypeParser(1700, (val: string) => Number(val));
  // Parse INT8/BIGINT (OID 20) to JS number when safely representable
  pg.types.setTypeParser(20, (val: string) => {
    const n = Number(val);
    return Number.isSafeInteger(n) ? n : val;
  });
}

export interface CreatePgPoolOptions {
  connectionString: string;
  max?: number;
  ssl?: boolean | 'require';
}

export function createPgPool(options: CreatePgPoolOptions | string): Pool {
  configurePgTypeParsers();
  const opts = typeof options === 'string' ? { connectionString: options } : options;
  const conn = opts.connectionString.trim();
  if (!conn) {
    throw new Error('DATABASE_URL is required to connect to PostgreSQL');
  }

  const sslMode = opts.ssl ?? (process.env.DATABASE_SSL?.trim() as boolean | 'require' | undefined);
  const config: PoolConfig = {
    connectionString: conn,
    max: opts.max ?? 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(sslMode === true || sslMode === 'require' || sslMode === ('true' as unknown)
      ? { ssl: { rejectUnauthorized: false } }
      : {}),
  };

  return new pg.Pool(config);
}

let sharedPool: Pool | null = null;
let sharedPoolDsn: string | null = null;

export function getPgPool(connectionString?: string): Pool {
  const dsn = (connectionString ?? process.env.DATABASE_URL ?? '').trim();
  if (!dsn) {
    throw new Error('Missing DATABASE_URL environment variable');
  }
  if (!sharedPool || sharedPoolDsn !== dsn) {
    if (sharedPool) {
      void sharedPool.end().catch(() => {});
    }
    sharedPool = createPgPool(dsn);
    sharedPoolDsn = dsn;
  }
  return sharedPool;
}

export async function closePgPool(): Promise<void> {
  if (sharedPool) {
    const toClose = sharedPool;
    sharedPool = null;
    sharedPoolDsn = null;
    await toClose.end();
  }
}

export async function withPgTransaction<T>(
  pool: Pool,
  userId: string | null,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (userId) {
      await client.query('SET LOCAL ROLE app_authenticated');
      await client.query(`SELECT set_config('app.user_id', $1, true)`, [userId]);
    } else {
      await client.query(`SELECT set_config('app.user_id', '', true)`);
    }
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
