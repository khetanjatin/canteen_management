import { describe, expect, it } from 'vitest';
import { isPaymentSplitValid, moneyEquals, round2, sumMoney } from './money.js';

describe('money helpers', () => {
  it('rounds half away from zero to 2 decimals and normalizes -0', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
    expect(round2(12.344)).toBe(12.34);
    expect(round2(12.345)).toBe(12.35);
    expect(Object.is(round2(-0.001), 0)).toBe(true);
    expect(() => round2(Number.NaN)).toThrow(RangeError);
  });

  it('compares amounts accurately within tolerance despite binary float noise', () => {
    expect(moneyEquals(100.01, 100.0, 0.01)).toBe(true);
    expect(moneyEquals(99.99, 100.0, 0.01)).toBe(true);
    expect(moneyEquals(100.015, 100.0, 0.01)).toBe(false);
    expect(moneyEquals(100.02, 100.0, 0.01)).toBe(false);
    expect(moneyEquals(0.1 + 0.2, 0.3, 0)).toBe(true);
    expect(() => moneyEquals(10, 10, -0.01)).toThrow(RangeError);
  });

  it('sums amounts and validates payment split', () => {
    expect(sumMoney([10.1, 20.2, 30.3])).toBe(60.6);
    expect(isPaymentSplitValid(50, 30, 20.01, 100, 0.01)).toBe(true);
    expect(isPaymentSplitValid(50, 30, 20.02, 100, 0.01)).toBe(false);
  });
});
