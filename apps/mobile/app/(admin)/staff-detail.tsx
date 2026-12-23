import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StaffAdvancesCard } from '@/components/admin-people/staff-advances-card';
import { StaffCalendarGrid } from '@/components/admin-people/staff-calendar-grid';
import { BackHeader } from '@/components/layout/mobile-headers';
import {
  Avatar,
  Badge,
  Card,
  Chip,
  ChipRow,
  ErrorState,
  Screen,
  SkeletonCardList,
  StatTile,
  Text,
} from '@/components/ui';
import { useAdminStaffDetailQuery } from '@/hooks/use-admin-people-queries';
import { useLeaveTypesQuery, useShiftsQuery } from '@/hooks/use-attendance-queries';
import { buildStaffLeaveBalances, formatMinutesDuration } from '@/lib/attendance-helpers';
import { buildMonthChoicesFromServer } from '@/lib/manager-helpers';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { useServerTime } from '@/providers/server-time-provider';

export default function AdminStaffDetailScreen() {
  const router = useRouter();
  const serverTime = useServerTime();
  const { canteens } = useAdminCanteen();
  const { staffId = '', month } = useLocalSearchParams<{ staffId?: string; month?: string }>();

  const [selectedMonthYm, setSelectedMonthYm] = useState<string | null>(month ?? null);
  const activeMonthYm = selectedMonthYm ?? serverTime.businessDate.slice(0, 7);
  const monthChoices = useMemo(
    () => buildMonthChoicesFromServer(serverTime.businessDate, 12),
    [serverTime.businessDate],
  );

  const shiftsQuery = useShiftsQuery();
  const leaveTypesQuery = useLeaveTypesQuery();
  const detailQuery = useAdminStaffDetailQuery(staffId, activeMonthYm);

  const staff = detailQuery.data?.staff ?? null;
  const stats = detailQuery.data?.monthStats ?? null;
  const canteenName = staff
    ? (canteens.find((c) => c.id === staff.canteen_id)?.name ?? 'Unknown')
    : '';
  const shiftName = staff?.shift_id
    ? ((shiftsQuery.data ?? []).find((s) => s.id === staff.shift_id)?.name ?? null)
    : null;

  const balances = useMemo(() => {
    if (!staff) return [];
    return buildStaffLeaveBalances({
      staffId: staff.id,
      leaveTypes: leaveTypesQuery.data ?? [],
      allocations: detailQuery.data?.allocations ?? [],
      usedLeaveRows: detailQuery.data?.usedLeaveRows ?? [],
    });
  }, [staff, leaveTypesQuery.data, detailQuery.data?.allocations, detailQuery.data?.usedLeaveRows]);

  return (
    <Screen
      header={
        <BackHeader
          title={staff?.name ?? 'Staff Detail'}
          subtitle={staff ? `${staff.employee_code} • ${canteenName}` : activeMonthYm}
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/(admin)/staff'))}
        />
      }
      refreshing={detailQuery.isFetching}
      onRefresh={() => void detailQuery.refetch()}
    >
      {detailQuery.isLoading ? (
        <SkeletonCardList count={4} />
      ) : detailQuery.isError ? (
        <ErrorState
          message="Unable to load staff profile."
          onRetry={() => void detailQuery.refetch()}
        />
      ) : (
        <>
          {staff && (
            <Card padding={14} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={styles.identityRow}>
                  <Avatar name={staff.name} size={42} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="title">{staff.name}</Text>
                    <Text variant="small" tone="secondary">
                      {staff.employee_code} • {canteenName}
                      {staff.designation ? ` • ${staff.designation}` : ''}
                      {shiftName ? ` • ${shiftName}` : ''}
                    </Text>
                  </View>
                </View>
                <Badge
                  label={staff.is_active ? 'Active' : 'Inactive'}
                  tone={staff.is_active ? 'success' : 'neutral'}
                />
              </View>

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
            </Card>
          )}

          <View style={styles.tilesRow}>
            <StatTile
              label="Attendance"
              value={
                stats?.attendance_pct !== null && stats?.attendance_pct !== undefined
                  ? `${Number(stats.attendance_pct).toFixed(1)}%`
                  : '—'
              }
              tone="success"
            />
            <StatTile
              label="Punctuality"
              value={
                stats?.punctuality_pct !== null && stats?.punctuality_pct !== undefined
                  ? `${Number(stats.punctuality_pct).toFixed(1)}%`
                  : '—'
              }
            />
            <StatTile
              label="Overtime"
              value={formatMinutesDuration(Number(stats?.overtime_minutes ?? 0))}
              tone="accent"
            />
          </View>

          <Card padding={14} style={styles.card}>
            <Text variant="bodyStrong">Scorecard Breakdown ({activeMonthYm})</Text>
            <View style={styles.badges}>
              <Badge label={`Present ${stats?.present_days ?? 0}d`} tone="success" />
              <Badge label={`Half ${stats?.half_days ?? 0}d`} tone="warning" />
              <Badge
                label={`Absent ${stats?.absent_days ?? 0}d`}
                tone={(stats?.absent_days ?? 0) > 0 ? 'danger' : 'neutral'}
              />
              <Badge
                label={`Late ${stats?.late_count ?? 0} (${stats?.late_minutes ?? 0}m)`}
                tone={(stats?.late_count ?? 0) >= 3 ? 'warning' : 'neutral'}
              />
            </View>
          </Card>

          <StaffCalendarGrid
            monthYm={activeMonthYm}
            attendanceRows={detailQuery.data?.attendanceRows ?? []}
            holidays={detailQuery.data?.holidays ?? []}
            leaveTypes={leaveTypesQuery.data ?? []}
          />

          <Card padding={14} style={styles.card}>
            <Text variant="bodyStrong">{activeMonthYm.slice(0, 4)} Leave Balances</Text>
            <View style={styles.badges}>
              {balances.map((b) => (
                <Badge
                  key={b.leaveType.id}
                  label={`${b.leaveType.name}: ${b.remaining}/${b.allocated} (used ${b.used})`}
                  tone={b.remaining <= 0 ? 'warning' : 'success'}
                />
              ))}
            </View>
          </Card>

          <StaffAdvancesCard advances={detailQuery.data?.advances ?? []} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  tilesRow: { flexDirection: 'row', gap: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
