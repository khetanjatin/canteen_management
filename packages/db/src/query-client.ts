import {
  DbQueryRequestSchema,
  type CanteenDbClient,
  type DbError,
  type DbFilterClause,
  type DbQueryRequest,
  type DbQueryResult,
  type DbRpcRequest,
  type DbTableRequest,
  createDescriptorDbClient,
} from '@gla-canteen/shared';
import type { Pool, PoolClient } from 'pg';
import { withPgTransaction } from './pool.js';

const IDENT_RE = /^[a-z_][a-z0-9_]*$/;

const PUBLIC_RELATIONS = new Set([
  'app_settings',
  'canteens',
  'profiles',
  'user_credentials',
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
  'worker_job_runs',
  'clear_data_requests',
  'staff_month_stats',
  'canteen_day_productivity',
]);

interface RpcMeta {
  argNames: string[];
  argTypes: Map<string, string>;
  proretset: boolean;
  returnType: string;
}

const columnCache = new WeakMap<Pool, Map<string, Map<string, string>>>();
const rpcCache = new WeakMap<Pool, Map<string, RpcMeta>>();

function assertSafeIdent(name: string, label: string): string {
  const clean = name.trim();
  if (!IDENT_RE.test(clean)) {
    throw new Error(`Invalid SQL ${label}: "${name}"`);
  }
  return clean;
}

function quoteIdent(name: string, label = 'identifier'): string {
  return `"${assertSafeIdent(name, label)}"`;
}

function normalizePgError(err: unknown): DbError {
  if (err && typeof err === 'object') {
    const pgErr = err as {
      message?: unknown;
      code?: unknown;
      detail?: unknown;
      hint?: unknown;
    };
    return {
      message: typeof pgErr.message === 'string' ? pgErr.message : 'Database query failed',
      ...(typeof pgErr.code === 'string' ? { code: pgErr.code } : {}),
      ...(typeof pgErr.detail === 'string' ? { details: pgErr.detail } : {}),
      ...(typeof pgErr.hint === 'string' ? { hint: pgErr.hint } : {}),
    };
  }
  return { message: err instanceof Error ? err.message : 'Unknown database error' };
}

async function getRelationColumnTypes(
  pool: Pool,
  client: PoolClient,
  relation: string,
): Promise<Map<string, string>> {
  let poolMap = columnCache.get(pool);
  if (!poolMap) {
    poolMap = new Map();
    columnCache.set(pool, poolMap);
  }
  const cached = poolMap.get(relation);
  if (cached) {
    return cached;
  }

  const res = await client.query<{ column_name: string; udt_name: string }>(
    `select column_name, udt_name
     from information_schema.columns
     where table_schema = 'public' and table_name = $1`,
    [relation],
  );
  const map = new Map<string, string>();
  for (const row of res.rows) {
    map.set(row.column_name, row.udt_name);
  }
  if (map.size > 0) {
    poolMap.set(relation, map);
  }
  return map;
}

async function getRpcMetadata(pool: Pool, client: PoolClient, fnName: string): Promise<RpcMeta> {
  let poolMap = rpcCache.get(pool);
  if (!poolMap) {
    poolMap = new Map();
    rpcCache.set(pool, poolMap);
  }
  const cached = poolMap.get(fnName);
  if (cached) {
    return cached;
  }

  const res = await client.query<{
    arg_names: string[] | null;
    arg_type_names: string[] | null;
    proretset: boolean;
    ret_type: string;
  }>(
    `select
       p.proargnames as arg_names,
       coalesce(
         array(
           select t.typname
           from unnest(p.proargtypes) with ordinality as a(oid, ord)
           join pg_type t on t.oid = a.oid
           order by a.ord
         ),
         '{}'::text[]
       ) as arg_type_names,
       p.proretset,
       rt.typname as ret_type
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     join pg_type rt on rt.oid = p.prorettype
     where n.nspname = 'public'
       and p.proname = $1
     limit 1`,
    [fnName],
  );

  const row = res.rows[0];
  if (!row) {
    throw new Error(`PostgreSQL function public.${fnName} not found`);
  }

  const argNames = row.arg_names ?? [];
  const argTypeNames = row.arg_type_names ?? [];
  const argTypes = new Map<string, string>();
  for (let i = 0; i < argTypeNames.length; i++) {
    const argName = argNames[i];
    if (argName) {
      argTypes.set(argName, argTypeNames[i] ?? 'text');
    }
  }

  const meta: RpcMeta = {
    argNames,
    argTypes,
    proretset: row.proretset,
    returnType: row.ret_type,
  };
  poolMap.set(fnName, meta);
  return meta;
}

export function formatSelectProjection(columns?: string): string {
  const raw = (columns ?? '*').trim();
  if (!raw || raw === '*') {
    return '*';
  }
  return raw
    .split(',')
    .map((part) => quoteIdent(part, 'column'))
    .join(', ');
}

export function serializeValueForType(
  udtName: string | undefined,
  value: unknown,
  params: unknown[],
): string {
  if (udtName === 'jsonb' || udtName === 'json') {
    params.push(value === undefined || value === null ? null : JSON.stringify(value));
    return `$${params.length}::${udtName}`;
  }
  params.push(value);
  return `$${params.length}`;
}

export function splitPostgrestOrExpression(expr: string): string[] {
  const rawParts = expr.split(',');
  const parts: string[] = [];
  const clausePrefixRe = /^[a-z_][a-z0-9_]*\.(eq|neq|gt|gte|lt|lte|is|ilike|like)\./;

  for (const segment of rawParts) {
    if (clausePrefixRe.test(segment.trim()) || parts.length === 0) {
      parts.push(segment.trim());
    } else {
      parts[parts.length - 1] = `${parts[parts.length - 1]},${segment}`;
    }
  }
  return parts;
}

function buildComparisonSql(
  colQuoted: string,
  op: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'ilike' | 'like',
  value: unknown,
  params: unknown[],
): string {
  const symMap = {
    eq: '=',
    neq: '<>',
    gt: '>',
    gte: '>=',
    lt: '<',
    lte: '<=',
    ilike: 'ILIKE',
    like: 'LIKE',
  } as const;

  if (op === 'ilike' || op === 'like') {
    params.push(value);
    return `${colQuoted}::text ${symMap[op]} $${params.length}`;
  }
  params.push(value);
  return `${colQuoted} ${symMap[op]} $${params.length}`;
}

export function buildWhereClause(filters: readonly DbFilterClause[], params: unknown[]): string {
  if (filters.length === 0) {
    return '';
  }

  const conditions: string[] = [];
  for (const filter of filters) {
    switch (filter.kind) {
      case 'cmp': {
        const col = quoteIdent(filter.column, 'filter column');
        conditions.push(buildComparisonSql(col, filter.op, filter.value, params));
        break;
      }
      case 'in': {
        const col = quoteIdent(filter.column, 'in column');
        if (filter.values.length === 0) {
          conditions.push('FALSE');
        } else {
          const placeholders = filter.values.map((v) => {
            params.push(v);
            return `$${params.length}`;
          });
          conditions.push(`${col} IN (${placeholders.join(', ')})`);
        }
        break;
      }
      case 'is': {
        const col = quoteIdent(filter.column, 'is column');
        if (filter.value === null) {
          conditions.push(`${col} IS NULL`);
        } else if (filter.value === true) {
          conditions.push(`${col} IS TRUE`);
        } else {
          conditions.push(`${col} IS FALSE`);
        }
        break;
      }
      case 'not': {
        const col = quoteIdent(filter.column, 'not column');
        if (filter.op === 'is') {
          if (filter.value === null) {
            conditions.push(`${col} IS NOT NULL`);
          } else {
            conditions.push(`NOT (${col} IS ${filter.value ? 'TRUE' : 'FALSE'})`);
          }
        } else {
          conditions.push(`NOT (${buildComparisonSql(col, filter.op, filter.value, params)})`);
        }
        break;
      }
      case 'or': {
        const parts = splitPostgrestOrExpression(filter.expression);
        const orClauses: string[] = [];
        for (const part of parts) {
          const m = /^([a-z_][a-z0-9_]*)\.(eq|neq|gt|gte|lt|lte|is|ilike|like)\.(.*)$/.exec(part);
          if (!m) {
            throw new Error(`Invalid OR filter clause: "${part}"`);
          }
          const col = quoteIdent(m[1]!, 'or column');
          const op = m[2]! as 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'is' | 'ilike' | 'like';
          const rawVal = m[3]!;
          if (op === 'is') {
            if (rawVal === 'null') orClauses.push(`${col} IS NULL`);
            else if (rawVal === 'true') orClauses.push(`${col} IS TRUE`);
            else if (rawVal === 'false') orClauses.push(`${col} IS FALSE`);
            else throw new Error(`Invalid IS value in OR clause: "${rawVal}"`);
          } else {
            orClauses.push(buildComparisonSql(col, op, rawVal, params));
          }
        }
        if (orClauses.length > 0) {
          conditions.push(`(${orClauses.join(' OR ')})`);
        }
        break;
      }
    }
  }

  return conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
}

function finalizeCardinality(
  rows: unknown[],
  cardinality: DbTableRequest['cardinality'],
  count?: number | null,
): DbQueryResult<unknown> {
  if (cardinality === 'single') {
    if (rows.length !== 1) {
      return {
        data: null,
        error: {
          code: 'PGRST116',
          message:
            rows.length === 0
              ? 'JSON object requested, multiple (or no) rows returned'
              : 'JSON object requested, multiple rows returned',
        },
        count: count ?? null,
      };
    }
    return { data: rows[0], error: null, count: count ?? null };
  }

  if (cardinality === 'maybeSingle') {
    if (rows.length > 1) {
      return {
        data: null,
        error: {
          code: 'PGRST116',
          message: 'JSON object requested, multiple rows returned',
        },
        count: count ?? null,
      };
    }
    return { data: rows[0] ?? null, error: null, count: count ?? null };
  }

  return { data: rows, error: null, count: count ?? null };
}

async function runTableQueryOnClient(
  pool: Pool,
  client: PoolClient,
  req: DbTableRequest,
  userMode: boolean,
): Promise<DbQueryResult<unknown>> {
  const relation = assertSafeIdent(req.table, 'table');
  if (!PUBLIC_RELATIONS.has(relation)) {
    return {
      data: null,
      error: { code: '42P01', message: `Unknown relation "${relation}"` },
    };
  }
  if (userMode && relation === 'user_credentials') {
    return {
      data: null,
      error: { code: '42501', message: 'Permission denied for table user_credentials' },
    };
  }

  const relationSql = `public.${quoteIdent(relation, 'table')}`;

  if (req.op === 'select') {
    const params: unknown[] = [];
    const whereSql = buildWhereClause(req.filters, params);

    let totalCount: number | null = null;
    if (req.count === 'exact') {
      const countRes = await client.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM ${relationSql}${whereSql}`,
        params,
      );
      totalCount = countRes.rows[0]?.total ?? 0;
      if (req.head) {
        return { data: null, error: null, count: totalCount };
      }
    }

    const projection = formatSelectProjection(req.columns);
    const orderSql =
      req.orders.length > 0
        ? ` ORDER BY ${req.orders
            .map((o) => {
              const col = quoteIdent(o.column, 'order column');
              const dir = o.ascending ? 'ASC' : 'DESC';
              const nulls =
                o.nullsFirst === undefined ? '' : o.nullsFirst ? ' NULLS FIRST' : ' NULLS LAST';
              return `${col} ${dir}${nulls}`;
            })
            .join(', ')}`
        : '';

    const dataParams = [...params];
    let limitSql = '';
    if (req.range) {
      const offset = Math.max(0, req.range.from);
      const count = Math.max(0, req.range.to - req.range.from + 1);
      dataParams.push(count, offset);
      limitSql = ` LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`;
    } else if (req.limit !== undefined) {
      dataParams.push(req.limit);
      limitSql = ` LIMIT $${dataParams.length}`;
    }

    const rowsRes = await client.query(
      `SELECT ${projection} FROM ${relationSql}${whereSql}${orderSql}${limitSql}`,
      dataParams,
    );
    return finalizeCardinality(rowsRes.rows, req.cardinality, totalCount);
  }

  const colTypes = await getRelationColumnTypes(pool, client, relation);

  if (req.op === 'insert' || req.op === 'upsert') {
    const rawItems = Array.isArray(req.values) ? req.values : [req.values];
    const items = rawItems.filter(
      (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object',
    );
    if (items.length === 0) {
      return finalizeCardinality([], req.cardinality, 0);
    }

    const keySet = new Set<string>();
    for (const item of items) {
      for (const [k, v] of Object.entries(item)) {
        if (v !== undefined) {
          keySet.add(assertSafeIdent(k, 'insert column'));
        }
      }
    }
    const cols = Array.from(keySet);
    if (cols.length === 0) {
      throw new Error(`No columns supplied for ${req.op} into ${relation}`);
    }

    const params: unknown[] = [];
    const valuesRowsSql = items.map((item) => {
      const tuple = cols.map((col) => {
        const val = item[col];
        if (val === undefined) {
          return 'DEFAULT';
        }
        return serializeValueForType(colTypes.get(col), val, params);
      });
      return `(${tuple.join(', ')})`;
    });

    let conflictSql = '';
    if (req.op === 'upsert') {
      const conflictCols = (req.onConflict ?? 'id')
        .split(',')
        .map((c) => assertSafeIdent(c, 'conflict column'))
        .filter(Boolean);
      const conflictSet = new Set(conflictCols);
      const updateCols = cols.filter((c) => !conflictSet.has(c));
      if (updateCols.length === 0) {
        conflictSql = ` ON CONFLICT (${conflictCols.map((c) => quoteIdent(c)).join(', ')}) DO NOTHING`;
      } else {
        const assignments = updateCols
          .map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`)
          .join(', ');
        conflictSql = ` ON CONFLICT (${conflictCols.map((c) => quoteIdent(c)).join(', ')}) DO UPDATE SET ${assignments}`;
      }
    }

    const returningSql =
      req.columns !== undefined ? ` RETURNING ${formatSelectProjection(req.columns)}` : '';
    const sql = `INSERT INTO ${relationSql} (${cols.map((c) => quoteIdent(c)).join(', ')}) VALUES ${valuesRowsSql.join(', ')}${conflictSql}${returningSql}`;
    const res = await client.query(sql, params);
    return req.columns !== undefined
      ? finalizeCardinality(res.rows, req.cardinality)
      : { data: null, error: null };
  }

  if (req.op === 'update') {
    if (!req.values || typeof req.values !== 'object' || Array.isArray(req.values)) {
      throw new Error('Update requires a plain object payload');
    }
    const entries = Object.entries(req.values as Record<string, unknown>).filter(
      ([, v]) => v !== undefined,
    );
    if (entries.length === 0) {
      throw new Error('Update payload contains no fields');
    }

    const params: unknown[] = [];
    const setSql = entries
      .map(([k, v]) => {
        const col = assertSafeIdent(k, 'update column');
        const placeholder = serializeValueForType(colTypes.get(col), v, params);
        return `${quoteIdent(col)} = ${placeholder}`;
      })
      .join(', ');

    const whereSql = buildWhereClause(req.filters, params);
    const returningSql =
      req.columns !== undefined ? ` RETURNING ${formatSelectProjection(req.columns)}` : '';
    const sql = `UPDATE ${relationSql} SET ${setSql}${whereSql}${returningSql}`;
    const res = await client.query(sql, params);
    return req.columns !== undefined
      ? finalizeCardinality(res.rows, req.cardinality)
      : { data: null, error: null };
  }

  // delete
  const params: unknown[] = [];
  const whereSql = buildWhereClause(req.filters, params);
  const returningSql =
    req.columns !== undefined ? ` RETURNING ${formatSelectProjection(req.columns)}` : '';
  const sql = `DELETE FROM ${relationSql}${whereSql}${returningSql}`;
  const res = await client.query(sql, params);
  return req.columns !== undefined
    ? finalizeCardinality(res.rows, req.cardinality)
    : { data: null, error: null };
}

async function runRpcOnClient(
  pool: Pool,
  client: PoolClient,
  req: DbRpcRequest,
): Promise<DbQueryResult<unknown>> {
  const fnName = assertSafeIdent(req.fn, 'function');
  const meta = await getRpcMetadata(pool, client, fnName);

  const entries = Object.entries(req.args ?? {}).filter(([, val]) => val !== undefined);
  const params: unknown[] = [];
  const argAssignments = entries.map(([argName, val]) => {
    const cleanArg = assertSafeIdent(argName, 'RPC parameter');
    const argType = meta.argTypes.get(cleanArg);
    const placeholder = serializeValueForType(argType, val, params);
    return `${quoteIdent(cleanArg, 'RPC parameter')} => ${placeholder}`;
  });

  const callSql = `public.${quoteIdent(fnName, 'function')}(${argAssignments.join(', ')})`;

  if (meta.proretset) {
    const res = await client.query(`SELECT * FROM ${callSql}`, params);
    return { data: res.rows, error: null };
  }

  if (meta.returnType === 'void') {
    await client.query(`SELECT ${callSql}`, params);
    return { data: null, error: null };
  }

  const res = await client.query<{ __result: unknown }>(`SELECT ${callSql} AS __result`, params);
  return { data: res.rows[0]?.__result ?? null, error: null };
}

export async function executeDbRequest(
  pool: Pool,
  userId: string | null,
  rawRequest: DbQueryRequest,
  options?: { enforceUserMode?: boolean },
): Promise<DbQueryResult<unknown>> {
  const parsed = DbQueryRequestSchema.safeParse(rawRequest);
  if (!parsed.success) {
    return {
      data: null,
      error: {
        code: '22023',
        message: parsed.error.issues[0]?.message ?? 'Invalid database request',
      },
    };
  }

  const req = parsed.data;
  const userMode = options?.enforceUserMode ?? userId !== null;

  try {
    return await withPgTransaction(pool, userId, async (client) => {
      if (req.kind === 'rpc') {
        return runRpcOnClient(pool, client, req);
      }
      return runTableQueryOnClient(pool, client, req, userMode);
    });
  } catch (err) {
    return {
      data: null,
      error: normalizePgError(err),
    };
  }
}

export function createPgUserClient(pool: Pool, userId: string): CanteenDbClient {
  if (!userId.trim()) {
    throw new Error('userId is required for createPgUserClient');
  }
  return createDescriptorDbClient((req) =>
    executeDbRequest(pool, userId, req, { enforceUserMode: true }),
  );
}

export function createPgServiceClient(pool: Pool): CanteenDbClient {
  return createDescriptorDbClient((req) =>
    executeDbRequest(pool, null, req, { enforceUserMode: false }),
  );
}
