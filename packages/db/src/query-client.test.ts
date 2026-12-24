import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { configurePgTypeParsers } from './pool.js';
import {
  buildWhereClause,
  formatSelectProjection,
  serializeValueForType,
  splitPostgrestOrExpression,
} from './query-client.js';

describe('@gla-canteen/db SQL query helpers', () => {
  it('formats projections safely and rejects SQL injection attempts', () => {
    expect(formatSelectProjection('*')).toBe('*');
    expect(formatSelectProjection('id, username, role')).toBe('"id", "username", "role"');
    expect(() => formatSelectProjection('id; drop table sales--')).toThrow();
  });

  it('builds parameterized WHERE clauses for comparisons, IN, IS, NOT, and OR', () => {
    const params: unknown[] = [];
    const sql = buildWhereClause(
      [
        { kind: 'cmp', op: 'eq', column: 'canteen_id', value: 'cid-1' },
        { kind: 'in', column: 'status', values: ['draft', 'finalized'] },
        { kind: 'not', column: 'verified_by', op: 'is', value: null },
        { kind: 'or', expression: 'name.ilike.%tea,chai%,description.ilike.%hot%' },
      ],
      params,
    );

    expect(sql).toBe(
      ' WHERE "canteen_id" = $1 AND "status" IN ($2, $3) AND "verified_by" IS NOT NULL AND ("name"::text ILIKE $4 OR "description"::text ILIKE $5)',
    );
    expect(params).toEqual(['cid-1', 'draft', 'finalized', '%tea,chai%', '%hot%']);
  });

  it('splits OR expressions cleanly without breaking values with commas', () => {
    expect(splitPostgrestOrExpression('to_canteen_id.eq.u1,from_canteen_id.eq.u1')).toEqual([
      'to_canteen_id.eq.u1',
      'from_canteen_id.eq.u1',
    ]);
  });

  it('serializes jsonb parameters explicitly as jsonb strings', () => {
    const params: unknown[] = [];
    const placeholder = serializeValueForType('jsonb', ['a@b.com', 'c@d.com'], params);
    expect(placeholder).toBe('$1::jsonb');
    expect(params).toEqual(['["a@b.com","c@d.com"]']);
  });

  it('parses Postgres DATE, NUMERIC, INT8, and TIMESTAMPTZ to JSON-compatible primitives', () => {
    configurePgTypeParsers();
    expect(pg.types.getTypeParser(1082)('2026-12-24')).toBe('2026-12-24');
    expect(pg.types.getTypeParser(1700)('123.45')).toBe(123.45);
    expect(pg.types.getTypeParser(20)('42')).toBe(42);
    expect(pg.types.getTypeParser(1184)('2026-12-24 15:51:26.123+00')).toBe(
      '2026-12-24T15:51:26.123Z',
    );
  });
});
