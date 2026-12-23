import { describe, expect, it } from 'vitest';
import { businessDate } from './business-date.js';

describe('businessDate()', () => {
  it('handles Asia/Kolkata (DST-free) around midnight and 2h cutoff', () => {
    expect(businessDate('2026-12-20T23:59:59+05:30', 'Asia/Kolkata', 2)).toBe('2026-12-20');
    expect(businessDate('2026-12-21T00:00:00+05:30', 'Asia/Kolkata', 2)).toBe('2026-12-20');
    expect(businessDate('2026-12-21T01:59:59+05:30', 'Asia/Kolkata', 2)).toBe('2026-12-20');
    expect(businessDate('2026-12-21T02:00:00+05:30', 'Asia/Kolkata', 2)).toBe('2026-12-21');
  });

  it('matches UTC timestamps converted to Asia/Kolkata', () => {
    // 20:29:59 UTC == 01:59:59 IST next day -> still previous business day
    expect(businessDate('2026-12-20T20:29:59Z', 'Asia/Kolkata', 2)).toBe('2026-12-20');
    // 20:30:00 UTC == 02:00:00 IST next day -> rolls to new business day
    expect(businessDate('2026-12-20T20:30:00Z', 'Asia/Kolkata', 2)).toBe('2026-12-21');
  });

  it('handles year rollover and leap day across cutoff boundary in Asia/Kolkata', () => {
    expect(businessDate('2027-01-01T01:30:00+05:30', 'Asia/Kolkata', 2)).toBe('2026-12-31');
    expect(businessDate('2027-01-01T02:00:00+05:30', 'Asia/Kolkata', 2)).toBe('2027-01-01');
    expect(businessDate('2024-03-01T01:00:00+05:30', 'Asia/Kolkata', 2)).toBe('2024-02-29');
    expect(businessDate('2026-03-01T01:00:00+05:30', 'Asia/Kolkata', 2)).toBe('2026-02-28');
  });

  it('handles other timezones with custom cutoffs and DST transitions', () => {
    // America/New_York winter (EST -05:00), 4h cutoff
    expect(businessDate('2026-01-15T23:59:59-05:00', 'America/New_York', 4)).toBe('2026-01-15');
    expect(businessDate('2026-01-16T03:59:59-05:00', 'America/New_York', 4)).toBe('2026-01-15');
    expect(businessDate('2026-01-16T04:00:00-05:00', 'America/New_York', 4)).toBe('2026-01-16');

    // America/New_York DST spring-forward (2026-03-08 02:00 -> 03:00 EDT -04:00)
    expect(businessDate('2026-03-08T03:30:00-04:00', 'America/New_York', 4)).toBe('2026-03-07');
    expect(businessDate('2026-03-08T04:00:00-04:00', 'America/New_York', 4)).toBe('2026-03-08');

    // Zero cutoff in UTC
    expect(businessDate('2026-06-10T23:59:59Z', 'UTC', 0)).toBe('2026-06-10');
    expect(businessDate('2026-06-11T00:00:00Z', 'UTC', 0)).toBe('2026-06-11');
  });

  it('accepts Date objects and epoch timestamps, and rejects invalid inputs', () => {
    const d = new Date('2026-12-21T01:00:00+05:30');
    expect(businessDate(d, 'Asia/Kolkata', 2)).toBe('2026-12-20');
    expect(businessDate(d.getTime(), 'Asia/Kolkata', 2)).toBe('2026-12-20');

    expect(() => businessDate('not-a-date')).toThrow(RangeError);
    expect(() => businessDate(d, 'Asia/Kolkata', -1)).toThrow(RangeError);
    expect(() => businessDate(d, 'Asia/Kolkata', 24)).toThrow(RangeError);
    expect(() => businessDate(d, 'Invalid/Zone', 2)).toThrow(RangeError);
  });
});
