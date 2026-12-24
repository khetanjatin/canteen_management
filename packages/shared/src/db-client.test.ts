import { describe, expect, it, vi } from 'vitest';
import { createDescriptorDbClient, type DbQueryRequest } from './db-client.js';

describe('createDescriptorDbClient', () => {
  it('captures select filters, ordering, pagination, and single/maybeSingle descriptors cleanly', async () => {
    const requests: DbQueryRequest[] = [];
    const client = createDescriptorDbClient(async (req) => {
      requests.push(req);
      return { data: [{ id: '1' }], error: null, count: 1 };
    });

    await client
      .from('canteens')
      .select('id, name', { count: 'exact' })
      .eq('is_active', true)
      .or('name.ilike.%block%,location.ilike.%block%')
      .order('name', { ascending: true })
      .range(0, 19);

    expect(requests[0]).toEqual({
      kind: 'table',
      table: 'canteens',
      op: 'select',
      columns: 'id, name',
      count: 'exact',
      filters: [
        { kind: 'cmp', op: 'eq', column: 'is_active', value: true },
        { kind: 'or', expression: 'name.ilike.%block%,location.ilike.%block%' },
      ],
      orders: [{ column: 'name', ascending: true }],
      range: { from: 0, to: 19 },
      cardinality: 'many',
    });
  });

  it('captures mutations and RPC invocations cleanly', async () => {
    const transport = vi.fn(async () => ({ data: { ok: true }, error: null }));
    const client = createDescriptorDbClient(transport);

    await client.from('attendance').upsert(
      [
        {
          staff_id: '1',
          business_date: '2026-12-24',
          canteen_id: 'c1',
          marked_by: 'u1',
          status: 'present',
        },
      ],
      { onConflict: 'staff_id,business_date' },
    );
    await client.rpc('get_server_time');

    expect(transport).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        kind: 'table',
        table: 'attendance',
        op: 'upsert',
        onConflict: 'staff_id,business_date',
      }),
    );
    expect(transport).toHaveBeenNthCalledWith(2, {
      kind: 'rpc',
      fn: 'get_server_time',
      args: {},
    });
  });
});
