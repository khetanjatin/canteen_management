/**
 * Rounds a monetary amount to 2 decimal places (half away from zero), normalizing -0 to 0.
 */
export function round2(value: number): number {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Expected finite number, got ${value}`);
  }
  const sign = value < 0 ? -1 : 1;
  const rounded = sign * (Math.round((Math.abs(value) + 1e-12) * 100) / 100);
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Compares two monetary amounts within a non-negative tolerance (default 0.01)
 * using integer micro-unit scaling to avoid binary floating-point boundary errors.
 */
export function moneyEquals(a: number, b: number, tolerance = 0.01): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return false;
  }
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    throw new RangeError(`tolerance must be a non-negative finite number, got ${tolerance}`);
  }
  return Math.round(Math.abs(a - b) * 1_000_000) <= Math.round(tolerance * 1_000_000);
}

export function sumMoney(values: readonly number[]): number {
  let total = 0;
  for (const v of values) {
    total += v;
  }
  return round2(total);
}

export function isPaymentSplitValid(
  cash: number,
  online: number,
  other: number,
  total: number,
  tolerance = 0.01,
): boolean {
  return moneyEquals(cash + online + other, total, tolerance);
}
