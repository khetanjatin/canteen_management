import { AlertTriangle, CheckCheck, ChevronLeft, ChevronRight, Users } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import type {
  Attendance,
  Canteen,
  LeaveAllocation,
  LeaveType,
  Shift,
  Staff,
  StaffMonthStats,
} from '@gla-canteen/shared';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  IconButton,
  StickyActionBar,
  Text,
} from '@/components/ui';
import {
  buildStaffLeaveBalances,
  formatMinutesDuration,
  type AttendanceAnomalyFlag,
  type AttendanceDraftEntry,
} from '@/lib/attendance-helpers';
import { formatDisplayDate, useAppTheme } from '@/lib/theme';
import { ManagerStaffAttendanceCard } from './manager-staff-attendance-card';

export function AdminAttendanceDayCard({
  activeDate,
  todayBusinessDate,
  holidayName,
  staffList,
  drafts,
  completion,
  writesDisabled,
  onShiftDay,
  onMarkAllPresent,
}: {
  activeDate: string;
  todayBusinessDate: string;
  holidayName?: string | null;
  staffList: readonly Staff[];
  drafts: Record<string, AttendanceDraftEntry>;
  completion: {
    markedCount: number;
    totalCount: number;
    pendingCount: number;
  };
  writesDisabled: boolean;
  onShiftDay: (deltaDays: number) => void;
  onMarkAllPresent: () => void;
}) {
  const theme = useAppTheme();
  let present = 0;
  let half = 0;
  let absent = 0;
  let leave = 0;
  let off = 0;
  let unmarked = 0;
  for (const member of staffList) {
    const entry = drafts[member.id];
    if (!entry) unmarked += 1;
    else if (entry.status === 'present') present += 1;
    else if (entry.status === 'half_day') half += 1;
    else if (entry.status === 'absent') absent += 1;
    else if (entry.status === 'leave') leave += 1;
    else off += 1;
  }

  return (
    <Card padding={12} style={styles.dayCard}>
      <View style={styles.rowBetween}>
        <IconButton
          icon={<ChevronLeft size={18} color={theme.colors.textPrimary} />}
          variant="secondary"
          accessibilityLabel="Previous day"
          onPress={() => onShiftDay(-1)}
        />
        <View style={{ alignItems: 'center' }}>
          <Text variant="bodyStrong">{formatDisplayDate(activeDate)}</Text>
          <Text variant="caption" tone="muted">
            {activeDate === todayBusinessDate ? 'Today Business Date' : 'Historical View'}
          </Text>
        </View>
        <IconButton
          icon={<ChevronRight size={18} color={theme.colors.textPrimary} />}
          variant="secondary"
          accessibilityLabel="Next day"
          onPress={() => onShiftDay(1)}
        />
      </View>

      <View style={styles.rowBetween}>
        <View style={styles.completionLeft}>
          <Text variant="bodyStrong" tabular>
            {completion.markedCount}/{completion.totalCount} marked
          </Text>
          {holidayName ? <Badge label={holidayName} tone="info" /> : null}
        </View>
        <Button
          title="Mark all present"
          variant="ghost"
          size="compact"
          style={styles.markAllBtn}
          disabled={writesDisabled || staffList.length === 0}
          icon={<CheckCheck size={15} color={theme.tokens.colors.accent.solid} />}
          onPress={onMarkAllPresent}
        />
      </View>

      <View style={styles.metricBadges}>
        <Badge label={`P ${present}`} tone="success" />
        <Badge label={`HD ${half}`} tone="warning" />
        <Badge label={`A ${absent}`} tone={absent > 0 ? 'danger' : 'neutral'} />
        <Badge label={`L ${leave}`} />
        <Badge label={`WO ${off}`} />
        <Badge label={`Unmarked ${unmarked}`} tone={unmarked > 0 ? 'warning' : 'success'} />
      </View>
    </Card>
  );
}

export function AdminAttendanceAnomaliesCard({
  anomalies,
}: {
  anomalies: readonly AttendanceAnomalyFlag[];
}) {
  const theme = useAppTheme();

  return (
    <Card
      padding={14}
      style={
        anomalies.length > 0
          ? { borderColor: '#FECACA', backgroundColor: theme.colors.dangerBg }
          : undefined
      }
    >
      <View style={styles.rowBetween}>
        <View style={styles.iconTitle}>
          <AlertTriangle
            size={15}
            color={anomalies.length > 0 ? theme.colors.danger : theme.colors.textSecondary}
          />
          <Text variant="bodyStrong">Flagged Anomalies</Text>
        </View>
        <Badge
          label={anomalies.length === 0 ? 'None' : `${anomalies.length} Flagged`}
          tone={anomalies.length === 0 ? 'success' : 'danger'}
        />
      </View>

      {anomalies.length === 0 ? (
        <Text variant="small" tone="secondary">
          No attendance alerts or metric anomalies detected for this canteen and month.
        </Text>
      ) : (
        <View style={styles.list}>
          {anomalies.map((flag) => (
            <View
              key={flag.staffId}
              style={[
                styles.flagBox,
                {
                  backgroundColor: theme.colors.background,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text
                variant="bodyStrong"
                style={{
                  color: flag.severity === 'danger' ? theme.colors.danger : theme.colors.warning,
                }}
              >
                {flag.staffName}
              </Text>
              {flag.reasons.map((reason, idx) => (
                <Text key={idx} variant="small" tone="secondary">
                  • {reason}
                </Text>
              ))}
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

export function AdminDayMarkList({
  staffList,
  canteenMap,
  shiftMap,
  savedByStaff,
  drafts,
  leaveTypes,
  allocations,
  usedLeaveRows,
  dirtyStaffIds,
  queuedStaffIds,
  isStaffDisabled,
  emptyMessage,
  onUpdateDraft,
}: {
  staffList: readonly Staff[];
  canteenMap: Map<string, Canteen>;
  shiftMap: Map<string, Shift>;
  savedByStaff: Map<string, Attendance>;
  drafts: Record<string, AttendanceDraftEntry>;
  leaveTypes: readonly LeaveType[];
  allocations: readonly LeaveAllocation[];
  usedLeaveRows: readonly Pick<Attendance, 'staff_id' | 'leave_type_id'>[];
  dirtyStaffIds: Set<string>;
  queuedStaffIds: Set<string>;
  isStaffDisabled: (staff: Staff) => boolean;
  emptyMessage: string;
  onUpdateDraft: (staffId: string, entry: AttendanceDraftEntry) => void;
}) {
  const theme = useAppTheme();

  if (staffList.length === 0) {
    return (
      <EmptyState
        icon={<Users size={22} color={theme.colors.textMuted} />}
        title="No Active Staff"
        message={emptyMessage}
      />
    );
  }

  return (
    <View style={styles.list}>
      {staffList.map((member) => (
        <ManagerStaffAttendanceCard
          key={member.id}
          staff={member}
          canteenName={canteenMap.get(member.canteen_id)?.name}
          shift={member.shift_id ? shiftMap.get(member.shift_id) : undefined}
          saved={savedByStaff.get(member.id)}
          draft={drafts[member.id]}
          leaveBalances={buildStaffLeaveBalances({
            staffId: member.id,
            leaveTypes,
            allocations,
            usedLeaveRows,
          })}
          isDirty={dirtyStaffIds.has(member.id)}
          isQueued={queuedStaffIds.has(member.id)}
          disabled={isStaffDisabled(member)}
          onChange={(next) => onUpdateDraft(member.id, next)}
        />
      ))}
    </View>
  );
}

export function AdminMonthSummaryList({
  staffList,
  canteenMap,
  monthStats,
}: {
  staffList: readonly Staff[];
  canteenMap: Map<string, Canteen>;
  monthStats: readonly StaffMonthStats[];
}) {
  const theme = useAppTheme();
  const statMap = new Map(monthStats.map((s) => [s.staff_id, s]));

  if (staffList.length === 0) {
    return (
      <EmptyState
        icon={<Users size={22} color={theme.colors.textMuted} />}
        title="No Staff Records"
        message="No staff records found across canteens."
      />
    );
  }

  return (
    <View style={styles.list}>
      {staffList.map((member) => {
        const st = statMap.get(member.id);
        const canteenName = canteenMap.get(member.canteen_id)?.name;
        const attPct =
          st?.attendance_pct !== null && st?.attendance_pct !== undefined
            ? Number(st.attendance_pct)
            : null;
        return (
          <Card key={member.id} padding={12} style={styles.itemCard}>
            <View style={styles.rowBetween}>
              <View style={styles.identityRow}>
                <Avatar name={member.name} size={32} />
                <View style={styles.identity}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {member.name}
                  </Text>
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {canteenName ? `${canteenName} • ` : ''}
                    {member.employee_code}
                    {member.designation ? ` • ${member.designation}` : ''}
                  </Text>
                </View>
              </View>
              <Badge
                label={attPct !== null ? `${attPct.toFixed(1)}% Att` : 'No data'}
                tone={attPct === null ? 'neutral' : attPct < 75 ? 'danger' : 'success'}
              />
            </View>
            {st ? (
              <View style={styles.metricBadges}>
                <Badge label={`P ${st.present_days ?? 0}`} tone="success" />
                <Badge label={`HD ${st.half_days ?? 0}`} tone="warning" />
                <Badge
                  label={`A ${st.absent_days ?? 0}`}
                  tone={(st.absent_days ?? 0) > 0 ? 'danger' : 'neutral'}
                />
                <Badge label={`L ${st.leave_days ?? 0}`} />
                <Badge
                  label={`Late ${st.late_count ?? 0}`}
                  tone={(st.late_count ?? 0) >= 3 ? 'warning' : 'neutral'}
                />
                <Badge label={`OT ${formatMinutesDuration(Number(st.overtime_minutes ?? 0))}`} />
              </View>
            ) : (
              <Text variant="small" tone="muted">
                No attendance logged this month.
              </Text>
            )}
          </Card>
        );
      })}
    </View>
  );
}

export function AdminMonthOverview({
  monthChoices,
  activeMonthYm,
  onSelectMonth,
  anomalies,
  activeStaff,
  canteenMap,
  monthStats,
}: {
  monthChoices: readonly string[];
  activeMonthYm: string;
  onSelectMonth: (ym: string) => void;
  anomalies: readonly AttendanceAnomalyFlag[];
  activeStaff: readonly Staff[];
  canteenMap: Map<string, Canteen>;
  monthStats: readonly StaffMonthStats[];
}) {
  return (
    <View style={styles.list}>
      <ChipRow>
        {monthChoices.map((ym) => (
          <Chip
            key={ym}
            label={ym}
            selected={ym === activeMonthYm}
            onPress={() => onSelectMonth(ym)}
          />
        ))}
      </ChipRow>
      <AdminAttendanceAnomaliesCard anomalies={anomalies} />
      <AdminMonthSummaryList
        staffList={activeStaff}
        canteenMap={canteenMap}
        monthStats={monthStats}
      />
    </View>
  );
}

export function AdminAttendanceFooter({
  dirtyCount,
  saving,
  onSave,
}: {
  dirtyCount: number;
  saving: boolean;
  onSave: () => void;
}) {
  return (
    <StickyActionBar>
      <Button
        title={dirtyCount > 0 ? `Save Attendance (${dirtyCount})` : 'No Pending Changes'}
        variant="primary"
        size="primary"
        loading={saving}
        disabled={dirtyCount === 0}
        onPress={onSave}
      />
    </StickyActionBar>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  dayCard: { gap: 10 },
  itemCard: { gap: 8 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  completionLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  markAllBtn: {
    paddingHorizontal: 10,
  },
  iconTitle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  identity: { flex: 1, gap: 1 },
  flagBox: {
    borderRadius: 8,
    borderWidth: 1,
    padding: 10,
    gap: 2,
  },
  metricBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
