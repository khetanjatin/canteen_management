import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { Users } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { BackHeader } from '@/components/layout/mobile-headers';
import {
  Avatar,
  Badge,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  ErrorState,
  ListRow,
  Screen,
  SearchBar,
  SkeletonCardList,
} from '@/components/ui';
import { useAdminStaffDirectoryQuery } from '@/hooks/use-admin-people-queries';
import { useShiftsQuery } from '@/hooks/use-attendance-queries';
import { buildAdminStaffListRows } from '@/lib/admin-people-helpers';
import { formatMinutesDuration } from '@/lib/attendance-helpers';
import { buildMonthChoicesFromServer } from '@/lib/manager-helpers';
import { useAppTheme } from '@/lib/theme';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { useServerTime } from '@/providers/server-time-provider';

export default function AdminStaffListScreen() {
  const theme = useAppTheme();
  const router = useRouter();
  const serverTime = useServerTime();
  const { canteens } = useAdminCanteen();

  const [selectedMonthYm, setSelectedMonthYm] = useState<string | null>(null);
  const [canteenFilter, setCanteenFilter] = useState<'all' | string>('all');
  const [search, setSearch] = useState('');

  const activeMonthYm = selectedMonthYm ?? serverTime.businessDate.slice(0, 7);
  const monthChoices = useMemo(
    () => buildMonthChoicesFromServer(serverTime.businessDate, 12),
    [serverTime.businessDate],
  );

  const shiftsQuery = useShiftsQuery();
  const dirQuery = useAdminStaffDirectoryQuery(activeMonthYm);

  const rows = useMemo(
    () =>
      buildAdminStaffListRows({
        staff: dirQuery.data?.staff ?? [],
        canteens,
        shifts: shiftsQuery.data ?? [],
        monthStats: dirQuery.data?.monthStats ?? [],
        canteenFilter,
        query: search,
      }),
    [
      dirQuery.data?.staff,
      dirQuery.data?.monthStats,
      canteens,
      shiftsQuery.data,
      canteenFilter,
      search,
    ],
  );

  const canteenOptions = useMemo(
    () => [
      { value: 'all', label: 'All Canteens' },
      ...canteens.filter((c) => c.is_active).map((c) => ({ value: c.id, label: c.name })),
    ],
    [canteens],
  );

  return (
    <Screen
      scroll={false}
      header={
        <BackHeader
          title={`Staff Directory (${rows.length})`}
          subtitle={`Month ${activeMonthYm}`}
          onBack={() => router.replace('/(admin)')}
        />
      }
    >
      <FlashList
        data={dirQuery.isLoading || dirQuery.isError ? [] : rows}
        keyExtractor={(item) => item.staff.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={dirQuery.isFetching}
            onRefresh={() => void dirQuery.refetch()}
            tintColor={theme.tokens.colors.accent.solid}
            colors={[theme.tokens.colors.accent.solid]}
          />
        }
        ListHeaderComponent={
          <View style={styles.headerBlock}>
            <SearchBar
              value={search}
              onChangeText={setSearch}
              placeholder="Search name, code, designation..."
            />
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
            <ChipRow>
              {canteenOptions.map((opt) => (
                <Chip
                  key={opt.value}
                  label={opt.label}
                  selected={opt.value === canteenFilter}
                  onPress={() => setCanteenFilter(opt.value)}
                />
              ))}
            </ChipRow>
            {dirQuery.isLoading && <SkeletonCardList count={4} />}
            {dirQuery.isError && (
              <ErrorState
                message="Unable to load staff directory."
                onRetry={() => void dirQuery.refetch()}
              />
            )}
          </View>
        }
        renderItem={({ item }) => {
          const pct = item.attendancePct;
          return (
            <Card padding={0} style={styles.itemCard}>
              <ListRow
                padded
                left={<Avatar name={item.staff.name} size={36} />}
                title={item.staff.name}
                subtitle={`${item.staff.employee_code} • ${item.canteenName}${item.staff.designation ? ` • ${item.staff.designation}` : ''}`}
                badge={
                  <Badge
                    label={pct !== null ? `${pct.toFixed(0)}% Att` : 'No data'}
                    tone={pct === null ? 'neutral' : pct < 75 ? 'danger' : 'success'}
                  />
                }
                chevron
                onPress={() =>
                  router.push({
                    pathname: '/(admin)/staff-detail',
                    params: { staffId: item.staff.id, month: activeMonthYm },
                  })
                }
              />
              <View style={[styles.metricsBar, { borderTopColor: theme.colors.border }]}>
                <Badge label={`P ${item.presentDays}`} tone="success" />
                <Badge label={`HD ${item.halfDays}`} tone="warning" />
                <Badge
                  label={`A ${item.absentDays}`}
                  tone={item.absentDays > 0 ? 'danger' : 'neutral'}
                />
                <Badge
                  label={`Late ${item.lateCount}`}
                  tone={item.lateCount >= 3 ? 'warning' : 'neutral'}
                />
                <Badge label={`OT ${formatMinutesDuration(item.overtimeMinutes)}`} />
              </View>
            </Card>
          );
        }}
        ListEmptyComponent={
          !dirQuery.isLoading && !dirQuery.isError ? (
            <EmptyState
              icon={<Users size={22} color={theme.colors.textMuted} />}
              title="No matching staff"
              message="Try clearing your search or choosing another canteen."
            />
          ) : null
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  listContent: { padding: 16, paddingBottom: 32 },
  headerBlock: { gap: 10, marginBottom: 12 },
  itemCard: { marginBottom: 8, overflow: 'hidden' },
  metricsBar: {
    borderTopWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
});
