import type { AttendanceStatus } from '@gla-canteen/shared';

export interface AttendanceQueueStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

export interface QueuedAttendanceRecord {
  idempotencyKey: string; // `${staff_id}:${business_date}`
  payload: {
    staff_id: string;
    canteen_id: string;
    business_date: string;
    status: AttendanceStatus;
    leave_type_id: string | null;
    check_in: string | null;
    check_out: string | null;
    overtime_minutes: number;
    note: string | null;
    marked_by: string;
  };
  queuedAt: string;
  attempts: number;
  lastError: string | null;
}

export interface RejectedQueueRecord {
  idempotencyKey: string;
  staff_id: string;
  business_date: string;
  reason: string;
}

export function getAttendanceQueueStorageKey(userId: string): string {
  return `gla_attendance_retry_queue_v1.${userId}`;
}

export function isRetriableNetworkError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { status?: unknown; code?: unknown; message?: unknown; name?: unknown };

  if (typeof errObj.code === 'string') {
    // Postgres SQLSTATE errors (42501 RLS, P0001 custom trigger, 23xxx constraint) are terminal
    if (
      errObj.code === '42501' ||
      errObj.code === 'P0001' ||
      errObj.code.startsWith('22') ||
      errObj.code.startsWith('23')
    ) {
      return false;
    }
  }

  if (typeof errObj.status === 'number') {
    if (errObj.status === 408 || errObj.status === 429 || errObj.status >= 500) {
      return true;
    }
    if (errObj.status >= 400 && errObj.status < 500) {
      return false;
    }
  }

  const msg = typeof errObj.message === 'string' ? errObj.message.toLowerCase() : '';
  return (
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('econn') ||
    msg.includes('offline')
  );
}

export async function readAttendanceQueue(
  storage: AttendanceQueueStorage,
  storageKey: string,
): Promise<QueuedAttendanceRecord[]> {
  try {
    const raw = await storage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as QueuedAttendanceRecord[]) : [];
  } catch {
    return [];
  }
}

async function writeAttendanceQueue(
  storage: AttendanceQueueStorage,
  storageKey: string,
  items: QueuedAttendanceRecord[],
): Promise<void> {
  if (items.length === 0) {
    await storage.removeItem(storageKey);
    return;
  }
  await storage.setItem(storageKey, JSON.stringify(items));
}

export async function enqueueAttendancePayloads(params: {
  storage: AttendanceQueueStorage;
  storageKey: string;
  payloads: readonly QueuedAttendanceRecord['payload'][];
  lastError?: string | null;
  nowIso?: string;
}): Promise<QueuedAttendanceRecord[]> {
  const existing = await readAttendanceQueue(params.storage, params.storageKey);
  const byKey = new Map<string, QueuedAttendanceRecord>(
    existing.map((item) => [item.idempotencyKey, item]),
  );
  const nowIso = params.nowIso ?? new Date().toISOString();

  for (const payload of params.payloads) {
    const key = `${payload.staff_id}:${payload.business_date}`;
    const prev = byKey.get(key);
    byKey.set(key, {
      idempotencyKey: key,
      payload,
      queuedAt: nowIso,
      attempts: (prev?.attempts ?? 0) + 1,
      lastError: params.lastError ?? 'Queued while network was unavailable',
    });
  }

  const next = Array.from(byKey.values());
  await writeAttendanceQueue(params.storage, params.storageKey, next);
  return next;
}

export async function flushAttendanceQueue(params: {
  storage: AttendanceQueueStorage;
  storageKey: string;
  submitOne: (payload: QueuedAttendanceRecord['payload']) => Promise<void>;
}): Promise<{
  succeededCount: number;
  remaining: QueuedAttendanceRecord[];
  rejected: RejectedQueueRecord[];
}> {
  const current = await readAttendanceQueue(params.storage, params.storageKey);
  if (current.length === 0) {
    return { succeededCount: 0, remaining: [], rejected: [] };
  }

  let succeededCount = 0;
  const remaining: QueuedAttendanceRecord[] = [];
  const rejected: RejectedQueueRecord[] = [];

  for (const item of current) {
    try {
      await params.submitOne(item.payload);
      succeededCount += 1;
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Attendance sync failed.';
      if (isRetriableNetworkError(err)) {
        remaining.push({
          ...item,
          attempts: item.attempts + 1,
          lastError: reason,
        });
      } else {
        // Terminal DB rule violation (e.g., locked canteen or edit window elapsed): drop and report
        rejected.push({
          idempotencyKey: item.idempotencyKey,
          staff_id: item.payload.staff_id,
          business_date: item.payload.business_date,
          reason,
        });
      }
    }
  }

  await writeAttendanceQueue(params.storage, params.storageKey, remaining);
  return { succeededCount, remaining, rejected };
}
