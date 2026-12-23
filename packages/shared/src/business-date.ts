const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const DEFAULT_CUTOFF_HOURS = 2;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Computes the business date (`YYYY-MM-DD`) matching PostgreSQL's
 * `((ts at time zone tz) - make_interval(hours => cutoff_hours))::date`.
 */
export function businessDate(
  now: Date | string | number = new Date(),
  tz: string = DEFAULT_TIMEZONE,
  cutoffHours: number = DEFAULT_CUTOFF_HOURS,
): string {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError('Invalid date passed to businessDate()');
  }

  if (!Number.isInteger(cutoffHours) || cutoffHours < 0 || cutoffHours > 23) {
    throw new RangeError(`cutoffHours must be an integer between 0 and 23, got ${cutoffHours}`);
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const map = new Map<string, number>();
  for (const part of parts) {
    if (part.type !== 'literal') {
      map.set(part.type, Number(part.value));
    }
  }

  const year = map.get('year');
  const month = map.get('month');
  const day = map.get('day');
  const hour = map.get('hour');
  const minute = map.get('minute');
  const second = map.get('second');

  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined ||
    second === undefined
  ) {
    throw new Error(`Unable to format date parts for timezone "${tz}"`);
  }

  const shifted = new Date(Date.UTC(year, month - 1, day, hour - cutoffHours, minute, second));

  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}
