import { describe, expect, it } from 'vitest';
import {
  countInclusiveDays,
  resolveDateRangeFromPeriod,
  shiftIsoDateDays,
  type WorkspaceClockContext,
} from './server-time';
import { classifyStockSeverity, parseStockFilters } from './stock';
import { parseSuppliesFilters } from './supplies';
import { parseSalesFilters } from './sales';

const CLOCK: WorkspaceClockContext = {
  now: '2026-12-20T16:00:00Z',
  businessDate: '2026-12-20',
  timezone: 'Asia/Kolkata',
  cutoff: 2,
  historyDefaultDays: 30,
  lowStockThreshold: 20,
  criticalStockThreshold: 5,
  paymentTolerance: 0.01,
};

describe('Workspace date utilities, stock thresholds, and filter parsers', () => {
  it('resolves business-date period presets accurately using server business date', () => {
    expect(shiftIsoDateDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(countInclusiveDays('2026-12-18', '2026-12-20')).toBe(3);

    expect(resolveDateRangeFromPeriod('today', '2026-12-20')).toEqual({
      period: 'today',
      from: '2026-12-20',
      to: '2026-12-20',
    });
    expect(resolveDateRangeFromPeriod('7d', '2026-12-20')).toEqual({
      period: '7d',
      from: '2026-12-14',
      to: '2026-12-20',
    });
    expect(resolveDateRangeFromPeriod('this_month', '2026-12-20')).toEqual({
      period: 'this_month',
      from: '2026-12-01',
      to: '2026-12-20',
    });
    expect(resolveDateRangeFromPeriod('last_month', '2026-12-20')).toEqual({
      period: 'last_month',
      from: '2026-11-01',
      to: '2026-11-30',
    });
  });

  it('classifies standard stock against critical/low thresholds and preserves meter mode', () => {
    expect(classifyStockSeverity(5, 'standard', 20, 5)).toBe('critical');
    expect(classifyStockSeverity(0, 'standard', 20, 5)).toBe('critical');
    expect(classifyStockSeverity(18, 'standard', 20, 5)).toBe('low');
    expect(classifyStockSeverity(21, 'standard', 20, 5)).toBe('ok');
    expect(classifyStockSeverity(2, 'meter', 20, 5)).toBe('meter');
  });

  it('parses Stock, Supplies, and Sales workspace query parameters safely', () => {
    expect(
      parseStockFilters(
        new URLSearchParams({ tab: 'history', historyMode: 'range', severity: 'low' }),
        CLOCK,
      ),
    ).toMatchObject({
      tab: 'history',
      historyMode: 'range',
      severity: 'low',
      day: '2026-12-20',
    });

    expect(
      parseSuppliesFilters(
        new URLSearchParams({ period: '7d', sortBy: 'total_amount', sortDir: 'asc' }),
        CLOCK,
        'main',
      ),
    ).toMatchObject({
      period: '7d',
      direction: 'outbound',
      sortBy: 'total_amount',
      sortDir: 'asc',
    });

    expect(
      parseSalesFilters(
        new URLSearchParams({ view: 'item_wise', verificationStatus: 'verified' }),
        CLOCK,
      ),
    ).toMatchObject({
      view: 'item_wise',
      verificationStatus: 'verified',
    });
  });
});
