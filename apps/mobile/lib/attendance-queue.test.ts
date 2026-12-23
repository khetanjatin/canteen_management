import { describe, expect, it } from 'vitest';
import {
  enqueueAttendancePayloads,
  flushAttendanceQueue,
  isRetriableNetworkError,
  readAttendanceQueue,
  type AttendanceQueueStorage,
  type QueuedAttendanceRecord,
} from './attendance-queue';

function createMemoryStorage(): AttendanceQueueStorage {
  const map = new Map<string, string>();
  return {
    async getItem(key) {
      return map.get(key) ?? null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
    async removeItem(key) {
      map.delete(key);
    },
  };
}

function makePayload(
  staffId: string,
  status: 'present' | 'absent' = 'present',
): QueuedAttendanceRecord['payload'] {
  return {
    staff_id: staffId,
    canteen_id: 'canteen-1',
    business_date: '2026-12-21',
    status,
    leave_type_id: null,
    check_in: '07:00',
    check_out: '15:00',
    overtime_minutes: 0,
    note: null,
    marked_by: 'user-1',
  };
}

describe('attendance-queue', () => {
  it('distinguishes retriable network failures from DB rejections', () => {
    expect(isRetriableNetworkError(new Error('TypeError: Network request failed'))).toBe(true);
    expect(isRetriableNetworkError({ status: 503, message: 'Service Unavailable' })).toBe(true);
    expect(isRetriableNetworkError({ code: 'P0001', message: 'Canteen is locked' })).toBe(false);
    expect(isRetriableNetworkError({ code: '42501', message: 'RLS denied' })).toBe(false);
  });

  it('coalesces duplicate writes by staff_id:business_date idempotency key', async () => {
    const storage = createMemoryStorage();
    const key = 'q-user-1';

    await enqueueAttendancePayloads({
      storage,
      storageKey: key,
      payloads: [makePayload('staff-1', 'present'), makePayload('staff-2', 'absent')],
    });
    const afterUpdate = await enqueueAttendancePayloads({
      storage,
      storageKey: key,
      payloads: [makePayload('staff-1', 'absent')],
    });

    expect(afterUpdate).toHaveLength(2);
    expect(afterUpdate.find((i) => i.idempotencyKey === 'staff-1:2026-12-21')?.payload.status).toBe(
      'absent',
    );
  });

  it('flushes succeeded records, preserves retriable items, and drops permanent DB rejections', async () => {
    const storage = createMemoryStorage();
    const key = 'q-user-1';
    await enqueueAttendancePayloads({
      storage,
      storageKey: key,
      payloads: [makePayload('s-ok'), makePayload('s-net'), makePayload('s-db')],
    });

    const result = await flushAttendanceQueue({
      storage,
      storageKey: key,
      submitOne: async (payload) => {
        if (payload.staff_id === 's-net') {
          throw new Error('Failed to fetch');
        }
        if (payload.staff_id === 's-db') {
          throw Object.assign(new Error('Attendance edit window has passed'), { code: 'P0001' });
        }
      },
    });

    expect(result.succeededCount).toBe(1);
    expect(result.remaining).toHaveLength(1);
    expect(result.remaining[0]?.payload.staff_id).toBe('s-net');
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]?.reason).toContain('edit window');

    const persisted = await readAttendanceQueue(storage, key);
    expect(persisted).toHaveLength(1);
  });
});
