import { useMemo, useState } from 'react';
import type { Attendance, Shift, Staff } from '@gla-canteen/shared';
import { useToast } from '@/components/ui';
import {
  buildDraftFromExistingOrShift,
  createPresentDraftForStaff,
  type AttendanceDraftEntry,
} from '@/lib/attendance-helpers';
import { hapticError, hapticSuccess } from '@/lib/haptics';

interface SubmitBatchResult {
  savedCount: number;
  queuedCount: number;
}

export function useManagerAttendanceDrafts(params: {
  canteenId: string | null | undefined;
  profileId: string | null | undefined;
  activeDate: string;
  staffEmployed: Staff[];
  savedRows: Attendance[];
  shifts: Shift[];
  writesDisabled: boolean;
  isStaffDisabled?: (staff: Staff) => boolean;
  submitBatch: (
    payloads: readonly {
      staff_id: string;
      canteen_id: string;
      business_date: string;
      status: AttendanceDraftEntry['status'];
      leave_type_id: string | null;
      check_in: string | null;
      check_out: string | null;
      overtime_minutes: number;
      note: string | null;
      marked_by: string;
    }[],
    businessDate: string,
  ) => Promise<SubmitBatchResult>;
}) {
  const {
    canteenId,
    profileId,
    activeDate,
    staffEmployed,
    savedRows,
    shifts,
    writesDisabled,
    isStaffDisabled,
    submitBatch,
  } = params;
  const toast = useToast();
  const [editsByDate, setEditsByDate] = useState<
    Record<string, Record<string, AttendanceDraftEntry>>
  >({});
  const [saving, setSaving] = useState(false);

  const scopeKey = `${canteenId ?? ''}:${activeDate}`;

  const shiftMap = useMemo(() => new Map(shifts.map((s) => [s.id, s])), [shifts]);
  const savedByStaff = useMemo(() => new Map(savedRows.map((a) => [a.staff_id, a])), [savedRows]);

  const baseDrafts = useMemo(() => {
    const next: Record<string, AttendanceDraftEntry> = {};
    for (const member of staffEmployed) {
      const built = buildDraftFromExistingOrShift({
        staff: member,
        shift: member.shift_id ? shiftMap.get(member.shift_id) : undefined,
        existing: savedByStaff.get(member.id),
      });
      if (built) next[member.id] = built;
    }
    return next;
  }, [staffEmployed, savedByStaff, shiftMap]);

  const drafts = useMemo(
    () => ({
      ...baseDrafts,
      ...(editsByDate[scopeKey] ?? {}),
    }),
    [baseDrafts, editsByDate, scopeKey],
  );

  function updateDraft(staffId: string, entry: AttendanceDraftEntry) {
    setEditsByDate((prev) => ({
      ...prev,
      [scopeKey]: {
        ...(prev[scopeKey] ?? {}),
        [staffId]: entry,
      },
    }));
  }

  function clearDateDrafts(date: string) {
    const targetKey = `${canteenId ?? ''}:${date}`;
    setEditsByDate((prev) => {
      if (!prev[targetKey]) return prev;
      const copy = { ...prev };
      delete copy[targetKey];
      return copy;
    });
  }

  const dirtyStaffIds = useMemo(() => {
    const dirty = new Set<string>();
    for (const member of staffEmployed) {
      const draft = drafts[member.id];
      const saved = savedByStaff.get(member.id);
      if (!draft) continue;
      if (!saved) {
        dirty.add(member.id);
        continue;
      }
      const baseline = baseDrafts[member.id];
      if (
        !baseline ||
        draft.status !== baseline.status ||
        draft.leave_type_id !== baseline.leave_type_id ||
        (draft.check_in ?? '') !== (baseline.check_in ?? '') ||
        (draft.check_out ?? '') !== (baseline.check_out ?? '') ||
        draft.overtime_minutes !== baseline.overtime_minutes ||
        draft.note !== baseline.note
      ) {
        dirty.add(member.id);
      }
    }
    return dirty;
  }, [drafts, staffEmployed, savedByStaff, baseDrafts]);

  function markAllPresent() {
    if (writesDisabled) return;
    setEditsByDate((prev) => {
      const currentForDate = { ...baseDrafts, ...(prev[scopeKey] ?? {}) };
      const added: Record<string, AttendanceDraftEntry> = { ...(prev[scopeKey] ?? {}) };
      for (const member of staffEmployed) {
        if (isStaffDisabled?.(member)) continue;
        if (!currentForDate[member.id]) {
          added[member.id] = createPresentDraftForStaff(
            member,
            member.shift_id ? shiftMap.get(member.shift_id) : undefined,
          );
        }
      }
      return { ...prev, [scopeKey]: added };
    });
    hapticSuccess();
    toast.info('Unmarked staff pre-filled as Present. Tap Save Attendance to submit.');
  }

  async function saveDirtyDrafts() {
    if (!canteenId || dirtyStaffIds.size === 0) return;
    const staffById = new Map(staffEmployed.map((m) => [m.id, m]));
    const fallbackCanteenId = canteenId === 'ALL' ? '' : canteenId;
    const payloads = Array.from(dirtyStaffIds).flatMap((staffId) => {
      const d = drafts[staffId];
      const targetCanteenId = staffById.get(staffId)?.canteen_id ?? fallbackCanteenId;
      if (!d || !targetCanteenId) return [];
      return [
        {
          staff_id: staffId,
          canteen_id: targetCanteenId,
          business_date: activeDate,
          status: d.status,
          leave_type_id: d.status === 'leave' ? d.leave_type_id : null,
          check_in: d.check_in,
          check_out: d.check_out,
          overtime_minutes: d.overtime_minutes,
          note: d.note.trim() || null,
          marked_by: profileId ?? '',
        },
      ];
    });
    if (payloads.length === 0) return;
    setSaving(true);
    try {
      const res = await submitBatch(payloads, activeDate);
      clearDateDrafts(activeDate);
      hapticSuccess();
      if (res.queuedCount > 0) {
        toast.info(`Offline: queued ${res.queuedCount} record(s) for automatic sync.`);
      } else {
        toast.success(`Saved ${res.savedCount} attendance record(s).`);
      }
    } catch (err) {
      hapticError();
      toast.error(err instanceof Error ? err.message : 'Unable to save attendance.');
    } finally {
      setSaving(false);
    }
  }

  return {
    drafts,
    updateDraft,
    clearDateDrafts,
    dirtyStaffIds,
    saving,
    shiftMap,
    savedByStaff,
    markAllPresent,
    saveDirtyDrafts,
  };
}
