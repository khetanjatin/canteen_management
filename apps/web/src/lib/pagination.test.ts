import { describe, expect, it } from 'vitest';
import { parseCanteenFilters } from './master-data/canteens';
import {
  parseCatalogCategoryFilters,
  parseCatalogItemFilters,
  parseCatalogTab,
  parseCatalogUnitFilters,
} from './master-data/catalog';
import { parseUserFilters } from './master-data/users';
import { buildPaginationMeta, parsePaginationParams, sanitizeSearchTerm } from './pagination';

describe('server-side pagination, search sanitization, and filter parsing', () => {
  it('computes safe range offsets and caps pageSize', () => {
    const params = new URLSearchParams({ page: '3', pageSize: '200', q: 'chai,(test)%' });
    const parsed = parsePaginationParams(params, 10, 50);

    expect(parsed.page).toBe(3);
    expect(parsed.pageSize).toBe(50);
    expect(parsed.from).toBe(100);
    expect(parsed.to).toBe(149);
    expect(parsed.q).toBe('chai test');
    expect(sanitizeSearchTerm('  %foo_bar(1)  ')).toBe('foo bar 1');
  });

  it('builds clamped pagination metadata', () => {
    expect(buildPaginationMeta(5, 10, 23)).toEqual({
      page: 3,
      pageSize: 10,
      total: 23,
      totalPages: 3,
    });
    expect(buildPaginationMeta(1, 10, 0)).toEqual({
      page: 1,
      pageSize: 10,
      total: 0,
      totalPages: 1,
    });
  });

  it('parses canteen, user, and catalog query parameters safely', () => {
    const canteenFilters = parseCanteenFilters(
      new URLSearchParams({
        type: 'sub',
        lockStatus: 'locked',
        trackStock: 'untracked',
        page: '2',
      }),
    );
    expect(canteenFilters).toMatchObject({
      page: 2,
      type: 'sub',
      lockStatus: 'locked',
      trackStock: 'untracked',
    });

    const userFilters = parseUserFilters(
      new URLSearchParams({ role: 'manager', status: 'inactive', canteenId: 'abc' }),
    );
    expect(userFilters).toMatchObject({
      role: 'manager',
      status: 'inactive',
      canteenId: 'abc',
    });

    expect(parseCatalogTab('categories')).toBe('categories');
    expect(parseCatalogTab('unknown')).toBe('items');

    expect(
      parseCatalogItemFilters(new URLSearchParams({ stockMode: 'meter', status: 'active' })),
    ).toMatchObject({ stockMode: 'meter', status: 'active' });

    expect(
      parseCatalogCategoryFilters(new URLSearchParams({ stockMode: 'standard' })),
    ).toMatchObject({ stockMode: 'standard' });

    expect(
      parseCatalogUnitFilters(new URLSearchParams({ status: 'inactive', q: 'cup' })),
    ).toMatchObject({ status: 'inactive', q: 'cup' });
  });
});
