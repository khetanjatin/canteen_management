import { describe, expect, it } from 'vitest';

import { computeRecordDiff, formatAuditValue, summarizeChangedFields } from './diff';
import { localDateToUtcIsoRange, parseAuditFilters } from './server';

describe('audit log diff and filters', () => {
  it('computes field-level added, removed, changed, and unchanged diffs', () => {
    const fields = computeRecordDiff(
      {
        id: 'c1',
        is_locked: false,
        lock_reason: null,
        removed_key: 'legacy',
        nested: { a: 1, b: 2 },
      },
      {
        id: 'c1',
        is_locked: true,
        lock_reason: 'End of day',
        added_key: 42,
        nested: { b: 2, a: 1 },
      },
    );

    const byKey = new Map(fields.map((f) => [f.key, f]));
    expect(byKey.get('id')?.changeType).toBe('unchanged');
    expect(byKey.get('nested')?.changeType).toBe('unchanged');
    expect(byKey.get('is_locked')?.changeType).toBe('changed');
    expect(byKey.get('lock_reason')?.changeType).toBe('changed');
    expect(byKey.get('added_key')?.changeType).toBe('added');
    expect(byKey.get('removed_key')?.changeType).toBe('removed');

    const summary = summarizeChangedFields(fields, 5);
    expect(summary).toContain('+added_key');
    expect(summary).toContain('-removed_key');
    expect(summary).toContain('is_locked: false -> true');
    expect(formatAuditValue(null)).toBe('null');
    expect(formatAuditValue(undefined)).toBe('—');
  });

  it('parses audit filters and converts local dates to UTC ISO bounds', () => {
    const filters = parseAuditFilters(
      new URLSearchParams({
        page: '2',
        pageSize: '25',
        tableName: 'canteens',
        actorId: 'system',
        action: 'LOCK',
        from: '2026-12-01',
        to: '2026-12-21',
        q: '  main ',
      }),
    );
    expect(filters).toEqual({
      page: 2,
      pageSize: 25,
      tableName: 'canteens',
      actorId: 'system',
      action: 'LOCK',
      from: '2026-12-01',
      to: '2026-12-21',
      q: 'main',
    });

    const istRange = localDateToUtcIsoRange('2026-12-21', '2026-12-21', 'Asia/Kolkata');
    expect(istRange.startIso).toBe('2026-12-20T18:30:00.000Z');
    expect(istRange.endExclusiveIso).toBe('2026-12-21T18:30:00.000Z');
  });
});
