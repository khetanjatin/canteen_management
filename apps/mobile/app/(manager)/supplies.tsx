import { PackagePlus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AdminCanteenPill } from '@/components/admin/admin-canteen-selector';
import { AccountHeaderButton } from '@/components/layout/mobile-headers';
import { SupplyCard } from '@/components/manager/supply-card';
import { SupplyFormModal } from '@/components/manager/supply-form-modal';
import {
  Button,
  EmptyState,
  ErrorState,
  LockBanner,
  Screen,
  SectionHeader,
  SkeletonCardList,
  StickyActionBar,
  Text,
} from '@/components/ui';
import { useCanteenByIdQuery, useCanteensQuery } from '@/hooks/use-canteen-queries';
import {
  useCanteenStockQuery,
  useCatalogLookupQuery,
  useManagerSuppliesQuery,
  useOperationalThresholdsQuery,
} from '@/hooks/use-manager-queries';
import { mergeAllItemsWithStock } from '@/lib/manager-helpers';
import { formatDisplayDate, useAppTheme } from '@/lib/theme';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { useAuth } from '@/providers/auth-provider';
import { useServerTime } from '@/providers/server-time-provider';

export default function ManagerSuppliesScreen() {
  const theme = useAppTheme();
  const { profile } = useAuth();
  const { selectedCanteenId, selectedCanteen, canSwitchCanteen, refetchCanteens } =
    useAdminCanteen();
  const serverTime = useServerTime();
  const canteenId = profile?.canteen_id ?? selectedCanteenId;

  const canteenQuery = useCanteenByIdQuery(canteenId);
  const allCanteensQuery = useCanteensQuery();
  const thresholdsQuery = useOperationalThresholdsQuery();
  const catalogQuery = useCatalogLookupQuery();
  const stockQuery = useCanteenStockQuery(canteenId);
  const suppliesQuery = useManagerSuppliesQuery({
    canteenId,
    todayBusinessDate: serverTime.businessDate,
    canteens: allCanteensQuery.data ?? [],
    catalog: catalogQuery.data ?? [],
  });

  const [formOpen, setFormOpen] = useState(false);

  const thresholds = useMemo(
    () =>
      thresholdsQuery.data ?? {
        timezone: serverTime.timezone,
        business_day_cutoff_hours: serverTime.cutoff,
        history_default_days: 30,
        low_stock_threshold: 10,
        critical_stock_threshold: 3,
        payment_tolerance: 1,
      },
    [thresholdsQuery.data, serverTime.timezone, serverTime.cutoff],
  );

  const canteen = selectedCanteen ?? canteenQuery.data;
  const locked = Boolean(canteen?.is_locked);

  const stockItems = useMemo(
    () =>
      mergeAllItemsWithStock({
        catalog: catalogQuery.data ?? [],
        stockRows: stockQuery.data ?? [],
        thresholds,
        trackStock: canteen?.track_stock ?? true,
      }),
    [catalogQuery.data, stockQuery.data, thresholds, canteen?.track_stock],
  );

  const todaySupplies = useMemo(
    () => (suppliesQuery.data ?? []).filter((s) => s.business_date === serverTime.businessDate),
    [suppliesQuery.data, serverTime.businessDate],
  );

  const recentSupplies = useMemo(
    () => (suppliesQuery.data ?? []).filter((s) => s.business_date !== serverTime.businessDate),
    [suppliesQuery.data, serverTime.businessDate],
  );

  function handleRefresh() {
    void refetchCanteens();
    void canteenQuery.refetch();
    void stockQuery.refetch();
    void suppliesQuery.refetch();
  }

  return (
    <Screen
      collapsingTitle="Supplies"
      collapsingSubtitle={`${canteen?.name ?? 'Canteen'} • ${formatDisplayDate(serverTime.businessDate)}`}
      headerRight={
        <View style={styles.headerRight}>
          {canSwitchCanteen ? <AdminCanteenPill /> : null}
          <AccountHeaderButton group="manager" />
        </View>
      }
      refreshing={suppliesQuery.isFetching || stockQuery.isFetching}
      onRefresh={handleRefresh}
      footer={
        <StickyActionBar>
          {locked ? (
            <Text variant="small" tone="warning" style={styles.footerText}>
              Canteen is locked. Ask Super Admin to unlock before recording supplies.
            </Text>
          ) : (
            <Button
              title="Add Supply / Correction"
              variant="primary"
              size="primary"
              icon={<PackagePlus size={18} color="#FFFFFF" />}
              onPress={() => setFormOpen(true)}
            />
          )}
        </StickyActionBar>
      }
    >
      {locked && <LockBanner reason={canteen?.lock_reason} />}

      {suppliesQuery.isLoading ? (
        <SkeletonCardList count={3} />
      ) : suppliesQuery.isError ? (
        <ErrorState
          message={
            suppliesQuery.error instanceof Error
              ? suppliesQuery.error.message
              : 'Unable to load supplies'
          }
          onRetry={handleRefresh}
        />
      ) : (
        <>
          <SectionHeader title={`Today's Supplies (${todaySupplies.length})`} />
          {todaySupplies.length === 0 ? (
            <EmptyState
              icon={<PackagePlus size={22} color={theme.colors.textMuted} />}
              title="No supplies recorded today"
              message="Tap below to receive stock from the main hub or post a negative correction."
              actionTitle={!locked ? 'Add Supply' : undefined}
              onAction={() => setFormOpen(true)}
            />
          ) : (
            todaySupplies.map((supply) => <SupplyCard key={supply.id} supply={supply} isToday />)
          )}

          {recentSupplies.length > 0 && (
            <>
              <SectionHeader title={`Recent 30 Days (${recentSupplies.length})`} />
              {recentSupplies.map((supply) => (
                <SupplyCard key={supply.id} supply={supply} isToday={false} />
              ))}
            </>
          )}
        </>
      )}

      <SupplyFormModal
        key={canteen?.id ?? 'none'}
        visible={formOpen}
        toCanteen={canteen}
        canteens={allCanteensQuery.data ?? []}
        stockItems={stockItems}
        onClose={() => setFormOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footerText: { textAlign: 'center', paddingVertical: 4 },
});
