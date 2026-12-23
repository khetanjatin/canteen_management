import { ChevronDown, ChevronUp, Clock, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Attendance, AttendanceStatus, Shift, Staff } from '@gla-canteen/shared';
import {
  Avatar,
  Badge,
  BottomSheet,
  Button,
  Card,
  IconButton,
  Input,
  ListRow,
  SegmentedControl,
  Text,
} from '@/components/ui';
import {
  computeSuggestedOvertimeMinutes,
  formatMinutesDuration,
  MANAGER_ATTENDANCE_STATUS_OPTIONS,
  normalizeTimeHhMm,
  type AttendanceDraftEntry,
  type LeaveBalanceOption,
} from '@/lib/attendance-helpers';
import { hapticSelection } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';
import { TimeStepperModal } from './time-stepper-modal';

interface ManagerStaffAttendanceCardProps {
  staff: Staff;
  canteenName?: string;
  shift?: Shift;
  saved?: Attendance;
  draft?: AttendanceDraftEntry;
  leaveBalances: LeaveBalanceOption[];
  isDirty: boolean;
  isQueued: boolean;
  disabled: boolean;
  onChange: (next: AttendanceDraftEntry) => void;
}

const COMPACT_STATUS_OPTIONS: { value: AttendanceStatus; label: string }[] =
  MANAGER_ATTENDANCE_STATUS_OPTIONS.map((opt) => ({
    value: opt.value,
    label: opt.shortLabel === 'HD' ? '½' : opt.shortLabel,
  }));

export function ManagerStaffAttendanceCard({
  staff,
  canteenName,
  shift,
  saved,
  draft,
  leaveBalances,
  isDirty,
  isQueued,
  disabled,
  onChange,
}: ManagerStaffAttendanceCardProps) {
  const theme = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const [leaveSheetOpen, setLeaveSheetOpen] = useState(false);
  const [timePickerTarget, setTimePickerTarget] = useState<'check_in' | 'check_out' | null>(null);

  const shiftStart = normalizeTimeHhMm(shift?.start_time) || '08:00';
  const shiftEnd = normalizeTimeHhMm(shift?.end_time) || '17:00';

  const status = draft?.status;
  const needsTimes = status === 'present' || status === 'half_day';
  const isLeave = status === 'leave';

  const selectedLeave = leaveBalances.find(
    (b) => b.leaveType.id === (draft?.leave_type_id ?? null),
  );

  function selectStatus(nextStatus: AttendanceStatus) {
    if (disabled) return;
    hapticSelection();
    const withTimes = nextStatus === 'present' || nextStatus === 'half_day';
    const nextIn = withTimes ? (draft?.check_in ?? shiftStart) : null;
    const nextOut = withTimes ? (draft?.check_out ?? shiftEnd) : null;
    const defaultLeaveId =
      nextStatus === 'leave'
        ? (draft?.leave_type_id ??
          leaveBalances.find((b) => b.remaining > 0)?.leaveType.id ??
          leaveBalances[0]?.leaveType.id ??
          null)
        : null;

    onChange({
      staff_id: staff.id,
      status: nextStatus,
      leave_type_id: defaultLeaveId,
      check_in: nextIn,
      check_out: nextOut,
      overtime_minutes: withTimes ? (draft?.overtime_minutes ?? 0) : 0,
      note: draft?.note ?? '',
    });

    if (nextStatus === 'leave') {
      setLeaveSheetOpen(true);
    }
  }

  function handleTimePick(field: 'check_in' | 'check_out', hhMm: string) {
    if (!draft) return;
    const next: AttendanceDraftEntry = { ...draft, [field]: hhMm };
    if (field === 'check_out') {
      next.overtime_minutes = computeSuggestedOvertimeMinutes(hhMm, shiftEnd);
    }
    onChange(next);
  }

  function adjustOvertime(deltaMinutes: number) {
    if (!draft) return;
    hapticSelection();
    onChange({
      ...draft,
      overtime_minutes: Math.max(0, Math.min(720, draft.overtime_minutes + deltaMinutes)),
    });
  }

  const badgeTone = isQueued ? 'warning' : isDirty ? 'warning' : saved ? 'success' : 'neutral';
  const badgeLabel = isQueued ? 'Queued' : isDirty ? 'Unsaved' : saved ? 'Saved' : 'Unmarked';

  const shiftLabel = shift
    ? `${shift.name} (${shiftStart}-${shiftEnd})`
    : `${shiftStart}-${shiftEnd}`;
  const inTimeDisplay = normalizeTimeHhMm(draft?.check_in) || shiftStart;
  const outTimeDisplay = normalizeTimeHhMm(draft?.check_out) || shiftEnd;

  return (
    <Card padding={12} style={styles.card}>
      <Pressable
        onPress={() => setExpanded((prev) => !prev)}
        style={styles.headerRow}
        accessibilityRole="button"
        accessibilityLabel={`${staff.name}, ${badgeLabel}. Tap to ${expanded ? 'collapse' : 'expand'} time and overtime details`}
      >
        <Avatar name={staff.name} size={34} />
        <View style={styles.identity}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {staff.name}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {canteenName ? `${canteenName} • ` : ''}
            {staff.employee_code}
            {staff.designation ? ` • ${staff.designation}` : ''}
            {` • ${shiftLabel}`}
          </Text>
        </View>
        <View style={styles.headerRight}>
          {disabled ? <Badge label="Locked" tone="locked" /> : null}
          <Badge label={badgeLabel} tone={badgeTone} />
          <IconButton
            icon={
              expanded ? (
                <ChevronUp size={16} color={theme.colors.textSecondary} />
              ) : (
                <ChevronDown size={16} color={theme.colors.textSecondary} />
              )
            }
            accessibilityLabel={expanded ? 'Collapse details' : 'Expand details'}
            onPress={() => setExpanded((prev) => !prev)}
          />
        </View>
      </Pressable>

      <SegmentedControl
        compact
        options={COMPACT_STATUS_OPTIONS}
        value={(status ?? '') as AttendanceStatus}
        onChange={selectStatus}
        disabled={disabled}
      />

      {needsTimes && draft && (
        <View style={styles.inlineMeta}>
          <Text variant="small" tone="secondary" tabular>
            In {inTimeDisplay} • Out {outTimeDisplay}
            {draft.overtime_minutes > 0
              ? ` • OT ${formatMinutesDuration(draft.overtime_minutes)}`
              : ''}
          </Text>
          <Button
            title={expanded ? 'Hide details' : 'Edit times'}
            variant="ghost"
            size="compact"
            onPress={() => setExpanded((prev) => !prev)}
          />
        </View>
      )}

      {isLeave && draft && (
        <View style={styles.inlineMeta}>
          <Text variant="small" tone="secondary">
            Leave:{' '}
            <Text variant="small" style={{ fontWeight: '600' }}>
              {selectedLeave
                ? `${selectedLeave.leaveType.name} (${selectedLeave.remaining} left)`
                : 'Select type'}
            </Text>
          </Text>
          <Button
            title="Change type"
            variant="ghost"
            size="compact"
            disabled={disabled}
            onPress={() => setLeaveSheetOpen(true)}
          />
        </View>
      )}

      {expanded && draft && (
        <View style={[styles.expandedBox, { borderTopColor: theme.colors.border }]}>
          {needsTimes && (
            <>
              <View style={styles.timeRow}>
                <Pressable
                  disabled={disabled}
                  onPress={() => setTimePickerTarget('check_in')}
                  style={[
                    styles.timeBox,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit check in time for ${staff.name}, currently ${inTimeDisplay}`}
                >
                  <View style={styles.timeLabelRow}>
                    <Clock size={12} color={theme.colors.textMuted} />
                    <Text variant="caption" tone="muted">
                      Check In
                    </Text>
                  </View>
                  <Text variant="bodyStrong" tabular>
                    {inTimeDisplay}
                  </Text>
                </Pressable>

                <Pressable
                  disabled={disabled}
                  onPress={() => setTimePickerTarget('check_out')}
                  style={[
                    styles.timeBox,
                    { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit check out time for ${staff.name}, currently ${outTimeDisplay}`}
                >
                  <View style={styles.timeLabelRow}>
                    <Clock size={12} color={theme.colors.textMuted} />
                    <Text variant="caption" tone="muted">
                      Check Out
                    </Text>
                  </View>
                  <Text variant="bodyStrong" tabular>
                    {outTimeDisplay}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.otRow}>
                <View style={styles.otInfo}>
                  <View style={styles.timeLabelRow}>
                    <Sparkles size={12} color={theme.tokens.colors.accent.solid} />
                    <Text variant="small" tone="secondary" tabular>
                      OT: {formatMinutesDuration(draft.overtime_minutes)}
                    </Text>
                  </View>
                </View>
                <View style={styles.otButtons}>
                  <Button
                    title="-15m"
                    variant="secondary"
                    size="compact"
                    disabled={disabled || draft.overtime_minutes === 0}
                    onPress={() => adjustOvertime(-15)}
                  />
                  <Button
                    title="+30m"
                    variant="secondary"
                    size="compact"
                    disabled={disabled}
                    onPress={() => adjustOvertime(30)}
                  />
                </View>
              </View>
            </>
          )}

          <Input
            label="Note (optional)"
            placeholder="Late arrival reason or shift note..."
            value={draft.note}
            editable={!disabled}
            onChangeText={(note) => onChange({ ...draft, note })}
          />
        </View>
      )}

      <BottomSheet
        open={leaveSheetOpen}
        onClose={() => setLeaveSheetOpen(false)}
        title={`Leave Type • ${staff.name}`}
        subtitle="Select a leave category to deduct from annual balance"
        snapPoints={['55%']}
      >
        <View style={styles.leaveSheetList}>
          {leaveBalances.map((opt) => {
            const active = draft?.leave_type_id === opt.leaveType.id;
            return (
              <ListRow
                key={opt.leaveType.id}
                title={opt.leaveType.name}
                subtitle={`${opt.used} used of ${opt.allocated} annual days`}
                rightValue={`${opt.remaining} left`}
                badge={
                  <Badge
                    label={active ? 'Selected' : opt.remaining > 0 ? 'Available' : 'Empty'}
                    tone={active ? 'accent' : opt.remaining > 0 ? 'success' : 'warning'}
                  />
                }
                onPress={() => {
                  if (!draft) return;
                  hapticSelection();
                  onChange({ ...draft, leave_type_id: opt.leaveType.id });
                  setLeaveSheetOpen(false);
                }}
              />
            );
          })}
        </View>
      </BottomSheet>

      {timePickerTarget && draft && (
        <TimeStepperModal
          visible
          title={`${staff.name} — ${timePickerTarget === 'check_in' ? 'Check In' : 'Check Out'}`}
          initialTime={
            timePickerTarget === 'check_in'
              ? (draft.check_in ?? shiftStart)
              : (draft.check_out ?? shiftEnd)
          }
          shiftDefaultTime={timePickerTarget === 'check_in' ? shiftStart : shiftEnd}
          onSelect={(val) => handleTimePick(timePickerTarget, val)}
          onClose={() => setTimePickerTarget(null)}
        />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  identity: {
    flex: 1,
    gap: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  inlineMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  expandedBox: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 10,
  },
  timeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  timeBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 3,
    minHeight: 44,
  },
  timeLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  otRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  otInfo: { flex: 1 },
  otButtons: {
    flexDirection: 'row',
    gap: 6,
  },
  leaveSheetList: {
    gap: 2,
  },
});
