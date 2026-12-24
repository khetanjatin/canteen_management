import { z } from 'zod';
import type { Database } from './database.types.js';

export type PublicSchema = Database['public'];
export type PublicTableName = keyof PublicSchema['Tables'];
export type PublicViewName = keyof PublicSchema['Views'];
export type PublicRelationName = PublicTableName | PublicViewName;
export type PublicFunctionName = keyof PublicSchema['Functions'];

export type RelationRow<Name extends PublicRelationName> = Name extends PublicTableName
  ? PublicSchema['Tables'][Name]['Row']
  : Name extends PublicViewName
    ? PublicSchema['Views'][Name]['Row']
    : never;

export type TableInsert<Name extends PublicTableName> = PublicSchema['Tables'][Name]['Insert'];
export type TableUpdate<Name extends PublicTableName> = PublicSchema['Tables'][Name]['Update'];

export interface DbError {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
  status?: number;
}

export interface DbQueryResult<T> {
  data: T | null;
  error: DbError | null;
  count?: number | null;
}

export const DbFilterSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('cmp'),
    op: z.enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'ilike', 'like']),
    column: z.string().regex(/^[a-z_][a-z0-9_]*$/),
    value: z.unknown(),
  }),
  z.object({
    kind: z.literal('in'),
    column: z.string().regex(/^[a-z_][a-z0-9_]*$/),
    values: z.array(z.unknown()),
  }),
  z.object({
    kind: z.literal('is'),
    column: z.string().regex(/^[a-z_][a-z0-9_]*$/),
    value: z.union([z.null(), z.boolean()]),
  }),
  z.object({
    kind: z.literal('not'),
    column: z.string().regex(/^[a-z_][a-z0-9_]*$/),
    op: z.enum(['is', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'ilike', 'like']),
    value: z.unknown(),
  }),
  z.object({
    kind: z.literal('or'),
    expression: z.string().min(1).max(2000),
  }),
]);

export type DbFilterClause = z.infer<typeof DbFilterSchema>;

export const DbOrderClauseSchema = z.object({
  column: z.string().regex(/^[a-z_][a-z0-9_]*$/),
  ascending: z.boolean().default(true),
  nullsFirst: z.boolean().optional(),
});

export type DbOrderClause = z.infer<typeof DbOrderClauseSchema>;

export const DbTableRequestSchema = z.object({
  kind: z.literal('table'),
  table: z.string().regex(/^[a-z_][a-z0-9_]*$/),
  op: z.enum(['select', 'insert', 'update', 'upsert', 'delete']),
  columns: z.string().optional(),
  count: z.literal('exact').optional(),
  head: z.boolean().optional(),
  values: z.unknown().optional(),
  onConflict: z.string().optional(),
  filters: z.array(DbFilterSchema).default([]),
  orders: z.array(DbOrderClauseSchema).default([]),
  range: z
    .object({
      from: z.number().int().min(0),
      to: z.number().int().min(0),
    })
    .optional(),
  limit: z.number().int().min(0).optional(),
  cardinality: z.enum(['many', 'single', 'maybeSingle']).default('many'),
});

export type DbTableRequest = z.infer<typeof DbTableRequestSchema>;

export const DbRpcRequestSchema = z.object({
  kind: z.literal('rpc'),
  fn: z.string().regex(/^[a-z_][a-z0-9_]*$/),
  args: z.record(z.string(), z.unknown()).default({}),
});

export type DbRpcRequest = z.infer<typeof DbRpcRequestSchema>;

export const DbQueryRequestSchema = z.discriminatedUnion('kind', [
  DbTableRequestSchema,
  DbRpcRequestSchema,
]);

export type DbQueryRequest = z.infer<typeof DbQueryRequestSchema>;

export type DbTransport = (request: DbQueryRequest) => Promise<DbQueryResult<unknown>>;

export interface DbSelectOptions {
  count?: 'exact';
  head?: boolean;
}

export interface DbQueryBuilder<TResult> extends PromiseLike<DbQueryResult<TResult>> {
  select: <TReturn = TResult>(
    columns?: string,
    options?: DbSelectOptions,
  ) => DbQueryBuilder<TReturn>;
  eq: (column: string, value: unknown) => this;
  neq: (column: string, value: unknown) => this;
  gt: (column: string, value: unknown) => this;
  gte: (column: string, value: unknown) => this;
  lt: (column: string, value: unknown) => this;
  lte: (column: string, value: unknown) => this;
  in: (column: string, values: readonly unknown[]) => this;
  is: (column: string, value: null | boolean) => this;
  not: (
    column: string,
    op: 'is' | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'ilike' | 'like',
    value: unknown,
  ) => this;
  ilike: (column: string, pattern: string) => this;
  like: (column: string, pattern: string) => this;
  or: (expression: string) => this;
  order: (column: string, options?: { ascending?: boolean; nullsFirst?: boolean }) => this;
  range: (from: number, to: number) => this;
  limit: (count: number) => this;
  single: () => DbQueryBuilder<TResult extends Array<infer U> ? U : TResult>;
  maybeSingle: () => DbQueryBuilder<(TResult extends Array<infer U> ? U : TResult) | null>;
}

export interface DbRelationHandle<Name extends PublicRelationName> {
  select: <TRow = RelationRow<Name>>(
    columns?: string,
    options?: DbSelectOptions,
  ) => DbQueryBuilder<TRow[]>;
  insert: (
    values: Name extends PublicTableName
      ? TableInsert<Name> | readonly TableInsert<Name>[]
      : Record<string, unknown> | readonly Record<string, unknown>[],
  ) => DbQueryBuilder<RelationRow<Name>[]>;
  update: (
    values: Name extends PublicTableName ? TableUpdate<Name> : Record<string, unknown>,
  ) => DbQueryBuilder<RelationRow<Name>[]>;
  upsert: (
    values: Name extends PublicTableName
      ? TableInsert<Name> | readonly TableInsert<Name>[]
      : Record<string, unknown> | readonly Record<string, unknown>[],
    options?: { onConflict?: string },
  ) => DbQueryBuilder<RelationRow<Name>[]>;
  delete: () => DbQueryBuilder<RelationRow<Name>[]>;
}

export interface CanteenDbClient {
  from: <Name extends PublicRelationName>(table: Name) => DbRelationHandle<Name>;
  rpc: <Fn extends PublicFunctionName>(
    fn: Fn,
    ...args: PublicSchema['Functions'][Fn]['Args'] extends Record<PropertyKey, never>
      ? [params?: Record<string, never>]
      : Record<never, never> extends PublicSchema['Functions'][Fn]['Args']
        ? [params?: PublicSchema['Functions'][Fn]['Args']]
        : [params: PublicSchema['Functions'][Fn]['Args']]
  ) => PromiseLike<DbQueryResult<PublicSchema['Functions'][Fn]['Returns']>>;
}

class DescriptorQueryBuilder<TResult> implements DbQueryBuilder<TResult> {
  constructor(
    private readonly transport: DbTransport,
    private readonly state: DbTableRequest,
  ) {}

  select<TReturn = TResult>(columns = '*', options?: DbSelectOptions): DbQueryBuilder<TReturn> {
    return new DescriptorQueryBuilder<TReturn>(this.transport, {
      ...this.state,
      columns,
      ...(options?.count ? { count: options.count } : {}),
      ...(options?.head !== undefined ? { head: options.head } : {}),
    });
  }

  private pushFilter(filter: DbFilterClause): this {
    this.state.filters.push(filter);
    return this;
  }

  eq(column: string, value: unknown): this {
    return this.pushFilter({ kind: 'cmp', op: 'eq', column, value });
  }

  neq(column: string, value: unknown): this {
    return this.pushFilter({ kind: 'cmp', op: 'neq', column, value });
  }

  gt(column: string, value: unknown): this {
    return this.pushFilter({ kind: 'cmp', op: 'gt', column, value });
  }

  gte(column: string, value: unknown): this {
    return this.pushFilter({ kind: 'cmp', op: 'gte', column, value });
  }

  lt(column: string, value: unknown): this {
    return this.pushFilter({ kind: 'cmp', op: 'lt', column, value });
  }

  lte(column: string, value: unknown): this {
    return this.pushFilter({ kind: 'cmp', op: 'lte', column, value });
  }

  in(column: string, values: readonly unknown[]): this {
    return this.pushFilter({ kind: 'in', column, values: [...values] });
  }

  is(column: string, value: null | boolean): this {
    return this.pushFilter({ kind: 'is', column, value });
  }

  not(
    column: string,
    op: 'is' | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'ilike' | 'like',
    value: unknown,
  ): this {
    return this.pushFilter({ kind: 'not', column, op, value });
  }

  ilike(column: string, pattern: string): this {
    return this.pushFilter({ kind: 'cmp', op: 'ilike', column, value: pattern });
  }

  like(column: string, pattern: string): this {
    return this.pushFilter({ kind: 'cmp', op: 'like', column, value: pattern });
  }

  or(expression: string): this {
    return this.pushFilter({ kind: 'or', expression });
  }

  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }): this {
    this.state.orders.push({
      column,
      ascending: options?.ascending ?? true,
      ...(options?.nullsFirst !== undefined ? { nullsFirst: options.nullsFirst } : {}),
    });
    return this;
  }

  range(from: number, to: number): this {
    this.state.range = { from, to };
    return this;
  }

  limit(count: number): this {
    this.state.limit = count;
    return this;
  }

  single(): DbQueryBuilder<TResult extends Array<infer U> ? U : TResult> {
    this.state.cardinality = 'single';
    return this as unknown as DbQueryBuilder<TResult extends Array<infer U> ? U : TResult>;
  }

  maybeSingle(): DbQueryBuilder<(TResult extends Array<infer U> ? U : TResult) | null> {
    this.state.cardinality = 'maybeSingle';
    return this as unknown as DbQueryBuilder<(TResult extends Array<infer U> ? U : TResult) | null>;
  }

  then<TResult1 = DbQueryResult<TResult>, TResult2 = never>(
    onfulfilled?: ((value: DbQueryResult<TResult>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.transport(this.state).then(
      (res) => (onfulfilled ? onfulfilled(res as DbQueryResult<TResult>) : (res as TResult1)),
      onrejected ?? undefined,
    );
  }
}

export function createDescriptorDbClient(transport: DbTransport): CanteenDbClient {
  return {
    from<Name extends PublicRelationName>(table: Name): DbRelationHandle<Name> {
      const make = (
        op: DbTableRequest['op'],
        extra?: Partial<DbTableRequest>,
      ): DescriptorQueryBuilder<RelationRow<Name>[]> =>
        new DescriptorQueryBuilder<RelationRow<Name>[]>(transport, {
          kind: 'table',
          table,
          op,
          filters: [],
          orders: [],
          cardinality: 'many',
          ...extra,
        });

      return {
        select<TRow = RelationRow<Name>>(columns = '*', options?: DbSelectOptions) {
          return make('select', {
            columns,
            ...(options?.count ? { count: options.count } : {}),
            ...(options?.head !== undefined ? { head: options.head } : {}),
          }) as unknown as DbQueryBuilder<TRow[]>;
        },
        insert(values) {
          return make('insert', { values });
        },
        update(values) {
          return make('update', { values });
        },
        upsert(values, options) {
          return make('upsert', {
            values,
            ...(options?.onConflict ? { onConflict: options.onConflict } : {}),
          });
        },
        delete() {
          return make('delete');
        },
      };
    },

    rpc<Fn extends PublicFunctionName>(
      fn: Fn,
      ...args: PublicSchema['Functions'][Fn]['Args'] extends Record<PropertyKey, never>
        ? [params?: Record<string, never>]
        : Record<never, never> extends PublicSchema['Functions'][Fn]['Args']
          ? [params?: PublicSchema['Functions'][Fn]['Args']]
          : [params: PublicSchema['Functions'][Fn]['Args']]
    ) {
      const params = (args[0] ?? {}) as Record<string, unknown>;
      return transport({
        kind: 'rpc',
        fn: String(fn),
        args: params,
      }) as PromiseLike<DbQueryResult<PublicSchema['Functions'][Fn]['Returns']>>;
    },
  };
}
