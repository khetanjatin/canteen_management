import { useCallback, useMemo, useState } from 'react';
import type { Staff } from '@gla-canteen/shared';
import {
  AdminAttendanceDayCard,
  AdminAttendanceFooter,
  AdminDayMarkList,
  AdminMonthOverview,
} from '@/components/attendance/admin-attendance-views';
import { AttendanceRetryBanner } from '@/components/attendance/attendance-retry-banner';
import { UnsavedAttendanceModal } from '@/components/attendance/unsaved-attendance-modal';
import { AccountHeaderButton } from '@/components/layout/mobile-headers';
import { ErrorState, Screen, SearchBar, SegmentedControl, SkeletonCardList } from '@/components/ui';
import { useManagerAttendanceDrafts } from '@/hooks/use-manager-attendance-drafts';
import {
  useAdminMonthSummaryQuery,
  useAttendanceRetrySubmission,
  useCanteenLeaveYearQuery,
  useCanteenStaffQuery,
  useDayAttendanceQuery,
  useDayHolidaysQuery,
  useLeaveTypesQuery,
  useShiftsQuery,
} from '@/hooks/use-attendance-queries';
import { useOperationalThresholdsQuery } from '@/hooks/use-manager-queries';
import {
  buildAdminAttendanceAnomalies,
  computeDayCompletion,
  prepareAdminAllAttendanceLists,
} from '@/lib/attendance-helpers';
import { buildMonthChoicesFromServer, shiftIsoDate } from '@/lib/manager-helpers';
import { formatDisplayDate } from '@/lib/theme';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { useAuth } from '@/providers/auth-provider';
import { useServerTime } from '@/providers/server-time-provider';

export function AllCanteensAttendanceView() {
  const { profile } = useAuth();
  const serverTime = useServerTime();
  const { canteens, refetchCanteens } = useAdminCanteen();
  const accountGroup = profile?.role === 'manager' ? 'manager' : 'admin';

  const [mode, setMode] = useState<'day' | 'month'>('day');
  const [search, setSearch] = useState('');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedMonthYm, setSelectedMonthYm] = useState<string | null>(null);
  const [pendingSwitchDate, setPendingSwitchDate] = useState<string | null>(null);

  const activeDate = selectedDate ?? serverTime.businessDate;
  const activeMonthYm = selectedMonthYm ?? serverTime.businessDate.slice(0, 7);
  const monthChoices = useMemo(
    () => buildMonthChoicesFromServer(serverTime.businessDate, 12),
    [serverTime.businessDate],
  );
  const canteenMap = useMemo(() => new Map(canteens.map((c) => [c.id, c])), [canteens]);
  const thresholdsQuery = useOperationalThresholdsQuery();
  const shiftsQuery = useShiftsQuery();
  const leaveTypesQuery = useLeaveTypesQuery();
  const staffQuery = useCanteenStaffQuery('ALL');
  const dayQuery = useDayAttendanceQuery('ALL', activeDate);
  const holidaysQuery = useDayHolidaysQuery('ALL', activeDate);

  const lists = useMemo(
    () =>
      prepareAdminAllAttendanceLists({
        allStaff: staffQuery.data ?? [],
        canteenMap,
        activeDate,
        search,
      }),
    [staffQuery.data, canteenMap, activeDate, search],
  );

  const leaveYearQuery = useCanteenLeaveYearQuery(
    'ALL',
    Number(activeDate.slice(0, 4) || 2026),
    lists.employedIds,
  );
  const monthSummaryQuery = useAdminMonthSummaryQuery('ALL', activeMonthYm, lists.allStaffIds);
  const retrySync = useAttendanceRetrySubmission('ALL');
  const queuedStaffIds = useMemo(
    () =>
      new Set(
        retrySync.queuedItems.flatMap((i) =>
          i.payload.business_date === activeDate ? [i.payload.staff_id] : [],
        ),
      ),
    [retrySync.queuedItems, activeDate],
  );

  const editWindowDays = thresholdsQuery.data?.attendance_edit_window_days ?? 2;
  const outsideManagerWindow =
    profile?.role === 'manager' &&
    activeDate < shiftIsoDate(serverTime.businessDate, -editWindowDays);

  const isStaffDisabled = useCallback(
    (member: Staff) =>
      outsideManagerWindow ||
      Boolean(canteenMap.get(member.canteen_id)?.is_locked && profile?.role !== 'super_admin'),
    [canteenMap, outsideManagerWindow, profile?.role],
  );

  const draftCtrl = useManagerAttendanceDrafts({
    canteenId: 'ALL',
    profileId: profile?.id,
    activeDate,
    staffEmployed: lists.employedOnDate,
    savedRows: dayQuery.data ?? [],
    shifts: shiftsQuery.data ?? [],
    writesDisabled: outsideManagerWindow,
    isStaffDisabled,
    submitBatch: retrySync.submitBatch,
  });

  const anomalies = useMemo(
    () =>
      buildAdminAttendanceAnomalies({
        staffList: lists.sortedAllStaff,
        monthStats: monthSummaryQuery.data?.monthStats ?? [],
        openAlerts: monthSummaryQuery.data?.openAlerts ?? [],
      }),
    [lists.sortedAllStaff, monthSummaryQuery.data?.monthStats, monthSummaryQuery.data?.openAlerts],
  );

  const completion = useMemo(
    () =>
      computeDayCompletion({
        staffList: lists.employedOnDate,
        savedRows: dayQuery.data ?? [],
        drafts: draftCtrl.drafts,
      }),
    [lists.employedOnDate, dayQuery.data, draftCtrl.drafts],
  );

  function handleShiftDay(deltaDays: number) {
    const nextDate = shiftIsoDate(activeDate, deltaDays);
    if (draftCtrl.dirtyStaffIds.size > 0) setPendingSwitchDate(nextDate);
    else setSelectedDate(nextDate);
  }

  function handleRefresh() {
    void refetchCanteens();
    void staffQuery.refetch();
    void dayQuery.refetch();
    void monthSummaryQuery.refetch();
  }

  return (
    <Screen
      collapsingTitle="Attendance"
      collapsingSubtitle={`All Canteens (${lists.employedOnDate.length} staff) • ${formatDisplayDate(activeDate)}`}
      headerRight={<AccountHeaderButton group={accountGroup} />}
      refreshing={dayQuery.isFetching || monthSummaryQuery.isFetching}
      onRefresh={handleRefresh}
      footer={
        mode === 'day' ? (
          <AdminAttendanceFooter
            dirtyCount={draftCtrl.dirtyStaffIds.size}
            saving={draftCtrl.saving}
            onSave={() => void draftCtrl.saveDirtyDrafts()}
          />
        ) : undefined
      }
    >
      <SegmentedControl
        options={[
          { value: 'day', label: 'Day Register' },
          { value: 'month', label: `Month & Flags (${anomalies.length})` },
        ]}
        value={mode}
        onChange={setMode}
      />

      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder="Search staff, code, or canteen..."
      />

      {mode === 'day' ? (
        <>
          <AttendanceRetryBanner
            queuedCount={retrySync.queuedItems.length}
            flushing={retrySync.isFlushing}
            rejectedErrors={retrySync.rejectedItems}
            onRetry={() => void retrySync.flushQueueNow()}
            onDismissRejected={retrySync.dismissRejected}
          />
          <AdminAttendanceDayCard
            activeDate={activeDate}
            todayBusinessDate={serverTime.businessDate}
            holidayName={holidaysQuery.data?.[0]?.name ?? null}
            staffList={lists.employedOnDate}
            drafts={draftCtrl.drafts}
            completion={completion}
            writesDisabled={outsideManagerWindow}
            onShiftDay={handleShiftDay}
            onMarkAllPresent={draftCtrl.markAllPresent}
          />
        </>
      ) : null}

      {staffQuery.isLoading || dayQuery.isLoading ? (
        <SkeletonCardList count={4} />
      ) : staffQuery.isError ? (
        <ErrorState message="Unable to load attendance register." onRetry={handleRefresh} />
      ) : mode === 'day' ? (
        <AdminDayMarkList
          staffList={lists.filteredDayStaff}
          canteenMap={canteenMap}
          shiftMap={draftCtrl.shiftMap}
          savedByStaff={draftCtrl.savedByStaff}
          drafts={draftCtrl.drafts}
          leaveTypes={leaveTypesQuery.data ?? []}
          allocations={leaveYearQuery.data?.allocations ?? []}
          usedLeaveRows={leaveYearQuery.data?.usedLeaveRows ?? []}
          dirtyStaffIds={draftCtrl.dirtyStaffIds}
          queuedStaffIds={queuedStaffIds}
          isStaffDisabled={isStaffDisabled}
          emptyMessage={`No active staff match on ${formatDisplayDate(activeDate)}.`}
          onUpdateDraft={draftCtrl.updateDraft}
        />
      ) : (
        <AdminMonthOverview
          monthChoices={monthChoices}
          activeMonthYm={activeMonthYm}
          onSelectMonth={setSelectedMonthYm}
          anomalies={anomalies}
          activeStaff={lists.filteredActiveStaff}
          canteenMap={canteenMap}
          monthStats={monthSummaryQuery.data?.monthStats ?? []}
        />
      )}

      <UnsavedAttendanceModal
        visible={Boolean(pendingSwitchDate)}
        dirtyCount={draftCtrl.dirtyStaffIds.size}
        targetLabel={pendingSwitchDate ? formatDisplayDate(pendingSwitchDate) : ''}
        onDiscardAndProceed={() => {
          const target = pendingSwitchDate;
          draftCtrl.clearDateDrafts(activeDate);
          setPendingSwitchDate(null);
          if (target) setSelectedDate(target);
        }}
        onStay={() => setPendingSwitchDate(null)}
      />
    </Screen>
  );
}
