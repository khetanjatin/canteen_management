import { ServerTimeResponseSchema, businessDate, type Canteen } from '@gla-canteen/shared';
import type { createSupabaseServerClient } from '@/lib/supabase/server';

export type DateRangePeriod = 'today' | '7d' | '30d' | 'this_month' | 'last_month' | 'custom';

export interface WorkspaceClockContext {
  now: string;
  businessDate: string;
  timezone: string;
  cutoff: number;
  historyDefaultDays: number;
  lowStockThreshold: number;
  criticalStockThreshold: number;
  paymentTolerance: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string | null | undefined): value is string {
  return Boolean(value && ISO_DATE_RE.test(value));
}

export function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getPreviousMonthRange(referenceBusinessDate: string): { from: string; to: string } {
  const [y, m] = referenceBusinessDate.split('-').map(Number);
  const firstOfCurrentMonth = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, 1));
  const lastOfPrevMonth = new Date(firstOfCurrentMonth.getTime() - 86_400_000);
  const prevYear = lastOfPrevMonth.getUTCFullYear();
  const prevMonth = String(lastOfPrevMonth.getUTCMonth() + 1).padStart(2, '0');
  const prevLastDay = String(lastOfPrevMonth.getUTCDate()).padStart(2, '0');

  return {
    from: `${prevYear}-${prevMonth}-01`,
    to: `${prevYear}-${prevMonth}-${prevLastDay}`,
  };
}

export function countInclusiveDays(fromDate: string, toDate: string): number {
  if (!isIsoDate(fromDate) || !isIsoDate(toDate)) {
    return 1;
  }
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  const fromMs = Date.UTC(fy ?? 2026, (fm ?? 1) - 1, fd ?? 1);
  const toMs = Date.UTC(ty ?? 2026, (tm ?? 1) - 1, td ?? 1);
  if (toMs < fromMs) {
    return 1;
  }
  return Math.floor((toMs - fromMs) / 86_400_000) + 1;
}

export function resolveDateRangeFromPeriod(
  rawPeriod: string | null | undefined,
  serverBusinessDate: string,
  explicitFrom?: string | null,
  explicitTo?: string | null,
  defaultDays = 30,
): { period: DateRangePeriod; from: string; to: string } {
  const validPeriod: DateRangePeriod =
    rawPeriod === 'today' ||
    rawPeriod === '7d' ||
    rawPeriod === '30d' ||
    rawPeriod === 'this_month' ||
    rawPeriod === 'last_month' ||
    rawPeriod === 'custom'
      ? rawPeriod
      : '30d';

  if (validPeriod === 'custom') {
    const from = isIsoDate(explicitFrom) ? explicitFrom : serverBusinessDate;
    const to = isIsoDate(explicitTo) ? explicitTo : serverBusinessDate;
    return from <= to ? { period: 'custom', from, to } : { period: 'custom', from: to, to: from };
  }

  switch (validPeriod) {
    case 'today':
      return { period: 'today', from: serverBusinessDate, to: serverBusinessDate };
    case '7d':
      return {
        period: '7d',
        from: shiftIsoDateDays(serverBusinessDate, -6),
        to: serverBusinessDate,
      };
    case 'this_month':
      return {
        period: 'this_month',
        from: `${serverBusinessDate.slice(0, 7)}-01`,
        to: serverBusinessDate,
      };
    case 'last_month': {
      const prev = getPreviousMonthRange(serverBusinessDate);
      return { period: 'last_month', ...prev };
    }
    case '30d':
    default:
      return {
        period: '30d',
        from: shiftIsoDateDays(serverBusinessDate, -(Math.max(1, defaultDays) - 1)),
        to: serverBusinessDate,
      };
  }
}

export async function loadWorkspaceClockContext(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
): Promise<WorkspaceClockContext> {
  const [{ data: timeRaw, error: timeError }, { data: thresholdsRaw }] = await Promise.all([
    supabase.rpc('get_server_time'),
    supabase.rpc('get_operational_thresholds'),
  ]);

  if (timeError || !timeRaw) {
    throw new Error(`Failed to fetch server time: ${timeError?.message ?? 'missing payload'}`);
  }

  const parsedTime = ServerTimeResponseSchema.parse(timeRaw);
  const computedBusinessDate = businessDate(
    new Date(parsedTime.now),
    parsedTime.timezone,
    parsedTime.cutoff,
  );

  const thresholds = (thresholdsRaw ?? {}) as {
    history_default_days?: number;
    low_stock_threshold?: number;
    critical_stock_threshold?: number;
    payment_tolerance?: number;
  };

  return {
    now: parsedTime.now,
    businessDate: computedBusinessDate,
    timezone: parsedTime.timezone,
    cutoff: parsedTime.cutoff,
    historyDefaultDays: Number(thresholds.history_default_days ?? 30),
    lowStockThreshold: Number(thresholds.low_stock_threshold ?? 20),
    criticalStockThreshold: Number(thresholds.critical_stock_threshold ?? 5),
    paymentTolerance: Number(thresholds.payment_tolerance ?? 0.01),
  };
}

export async function resolveWorkspaceCanteen(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  requestedCanteenId?: string | null,
): Promise<{ canteens: Canteen[]; selectedCanteen: Canteen | null }> {
  const { data, error } = await supabase
    .from('canteens')
    .select('*')
    .order('type', { ascending: false }) // sub canteens first (track_stock=true)
    .order('name', { ascending: true });

  if (error) {
    throw new Error(`Failed loading canteens: ${error.message}`);
  }

  const canteens = data ?? [];
  if (canteens.length === 0) {
    return { canteens: [], selectedCanteen: null };
  }

  const requested = requestedCanteenId
    ? canteens.find((c) => c.id === requestedCanteenId)
    : undefined;
  const fallback = canteens.find((c) => c.track_stock && c.is_active) ?? canteens[0] ?? null;

  return {
    canteens,
    selectedCanteen: requested ?? fallback,
  };
}
