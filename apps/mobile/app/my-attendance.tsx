import { Calendar } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BackHeader } from '@/components/layout/mobile-headers';
import {
  Badge,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  ErrorState,
  ListRow,
  Screen,
  SectionHeader,
  SkeletonCardList,
  StatTile,
  Text,
} from '@/components/ui';
import {
  useLeaveTypesQuery,
  useMyAttendanceMonthQuery,
  useMyStaffProfileQuery,
} from '@/hooks/use-attendance-queries';
import {
  ALL_ATTENDANCE_STATUS_LABELS,
  buildStaffLeaveBalances,
  formatMinutesDuration,
  normalizeTimeHhMm,
} from '@/lib/attendance-helpers';
import { buildMonthChoicesFromServer } from '@/lib/manager-helpers';
import { formatDisplayDate, useAppTheme } from '@/lib/theme';
import { useServerTime } from '@/providers/server-time-provider';

export default function MyAttendanceScreen() {
  const theme = useAppTheme();
  const serverTime = useServerTime();
  const [selectedMonthYm, setSelectedMonthYm] = useState<string | null>(null);
  const activeMonthYm = selectedMonthYm ?? serverTime.businessDate.slice(0, 7);

  const monthChoices = useMemo(
    () => buildMonthChoicesFromServer(serverTime.businessDate, 6),
    [serverTime.businessDate],
  );

  const staffQuery = useMyStaffProfileQuery();
  const leaveTypesQuery = useLeaveTypesQuery();
  const { attQuery, leaveQuery } = useMyAttendanceMonthQuery(staffQuery.data?.id, activeMonthYm);

  const leaveMap = useMemo(
    () => new Map((leaveTypesQuery.data ?? []).map((lt) => [lt.id, lt.name])),
    [leaveTypesQuery.data],
  );

  const balances = useMemo(() => {
    if (!staffQuery.data) return [];
    return buildStaffLeaveBalances({
      staffId: staffQuery.data.id,
      leaveTypes: leaveTypesQuery.data ?? [],
      allocations: leaveQuery.data?.allocations ?? [],
      usedLeaveRows: leaveQuery.data?.usedLeaveRows ?? [],
    });
  }, [staffQuery.data, leaveTypesQuery.data, leaveQuery.data]);

  const rows = useMemo(() => attQuery.data ?? [], [attQuery.data]);

  const summary = useMemo(() => {
    let present = 0;
    let half = 0;
    let absent = 0;
    let lateMins = 0;
    let otMins = 0;
    for (const r of rows) {
      if (r.status === 'present') present += 1;
      else if (r.status === 'half_day') half += 1;
      else if (r.status === 'absent') absent += 1;
      lateMins += Number(r.late_minutes ?? 0);
      otMins += Number(r.overtime_minutes ?? 0);
    }
    return { present, half, absent, lateMins, otMins };
  }, [rows]);

  return (
    <Screen
      safeBottom
      header={
        <BackHeader title="My Attendance" subtitle={staffQuery.data?.name ?? 'Self-service log'} />
      }
      refreshing={attQuery.isFetching || staffQuery.isFetching}
      onRefresh={() => {
        void staffQuery.refetch();
        void attQuery.refetch();
        void leaveQuery.refetch();
      }}
    >
      {staffQuery.isLoading ? (
        <SkeletonCardList count={3} />
      ) : staffQuery.isError ? (
        <ErrorState
          message="Unable to load staff profile."
          onRetry={() => void staffQuery.refetch()}
        />
      ) : !staffQuery.data ? (
        <EmptyState
          icon={<Calendar size={22} color={theme.colors.textMuted} />}
          title="No Linked Staff Profile"
          message="Your app user is not linked to an employee record (`staff.user_id`). Ask an admin to link your account."
        />
      ) : (
        <>
          <ChipRow>
            {monthChoices.map((ym) => (
              <Chip
                key={ym}
                label={ym}
                selected={ym === activeMonthYm}
                onPress={() => setSelectedMonthYm(ym)}
              />
            ))}
          </ChipRow>

          <View style={styles.tileRow}>
            <StatTile label="Present" value={String(summary.present)} tone="success" />
            <StatTile
              label="Absent / Half"
              value={`${summary.absent} / ${summary.half}`}
              tone={summary.absent > 0 ? 'danger' : 'primary'}
            />
            <StatTile
              label="OT Total"
              value={formatMinutesDuration(summary.otMins)}
              tone="accent"
            />
          </View>

          <Card padding={14} style={styles.card}>
            <Text variant="bodyStrong">{activeMonthYm.slice(0, 4)} Leave Balances</Text>
            <View style={styles.badges}>
              {balances.map((b) => (
                <Badge
                  key={b.leaveType.id}
                  label={`${b.leaveType.name}: ${b.remaining}/${b.allocated}`}
                  tone={b.remaining <= 0 ? 'warning' : 'success'}
                />
              ))}
            </View>
          </Card>

          <SectionHeader title={`Entries (${rows.length})`} />
          {attQuery.isLoading ? (
            <SkeletonCardList count={3} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<Calendar size={22} color={theme.colors.textMuted} />}
              title={`No logs for ${activeMonthYm}`}
              message="Attendance records marked for this month will appear here."
            />
          ) : (
            <Card padding={0} style={styles.grouped}>
              {rows.map((rec, idx) => {
                const subtitle =
                  rec.check_in || rec.check_out
                    ? `In ${normalizeTimeHhMm(rec.check_in) || '—'} • Out ${normalizeTimeHhMm(rec.check_out) || '—'}${rec.late_minutes > 0 ? ` • Late ${rec.late_minutes}m` : ''}${rec.overtime_minutes > 0 ? ` • OT ${formatMinutesDuration(rec.overtime_minutes)}` : ''}`
                    : rec.leave_type_id
                      ? (leaveMap.get(rec.leave_type_id) ?? 'Leave')
                      : 'Day off / holiday';
                return (
                  <ListRow
                    key={rec.id}
                    padded
                    title={formatDisplayDate(rec.business_date)}
                    subtitle={rec.note ? `${subtitle} • ${rec.note}` : subtitle}
                    badge={
                      <Badge
                        label={ALL_ATTENDANCE_STATUS_LABELS[rec.status]}
                        tone={
                          rec.status === 'present'
                            ? 'success'
                            : rec.status === 'absent'
                              ? 'danger'
                              : 'warning'
                        }
                      />
                    }
                    divider={idx < rows.length - 1}
                  />
                );
              })}
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tileRow: { flexDirection: 'row', gap: 8 },
  card: { gap: 10 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  grouped: { overflow: 'hidden' },
});
