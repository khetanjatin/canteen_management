import { PackagePlus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AdminCanteenPill } from '@/components/admin/admin-canteen-selector';
import { AccountHeaderButton } from '@/components/layout/mobile-headers';
import { SupplyCard } from '@/components/manager/supply-card';
import { SupplyFormModal } from '@/components/manager/supply-form-modal';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LockBanner,
  Screen,
  SectionHeader,
  SkeletonCardList,
  StickyActionBar,
  Text,
} from '@/components/ui';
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

export default function AdminSuppliesScreen() {
  const theme = useAppTheme();
  const { profile } = useAuth();
  const serverTime = useServerTime();
  const { canteens, selectedCanteen, selectedCanteenId, refetchCanteens } = useAdminCanteen();

  const [createOpen, setCreateOpen] = useState(false);

  const thresholdsQuery = useOperationalThresholdsQuery();
  const catalogQuery = useCatalogLookupQuery();
  const stockQuery = useCanteenStockQuery(selectedCanteenId);
  const suppliesQuery = useManagerSuppliesQuery({
    canteenId: selectedCanteenId,
    todayBusinessDate: serverTime.businessDate,
    canteens,
    catalog: catalogQuery.data ?? [],
  });

  const stockItems = useMemo(
    () =>
      mergeAllItemsWithStock({
        catalog: catalogQuery.data ?? [],
        stockRows: stockQuery.data ?? [],
        thresholds: thresholdsQuery.data ?? {
          low_stock_threshold: 10,
          critical_stock_threshold: 5,
        },
        trackStock: Boolean(selectedCanteen?.track_stock ?? true),
      }),
    [catalogQuery.data, stockQuery.data, thresholdsQuery.data, selectedCanteen?.track_stock],
  );

  const supplies = suppliesQuery.data ?? [];
  const todaySupplies = supplies.filter((s) => s.business_date === serverTime.businessDate);
  const recentSupplies = supplies.filter((s) => s.business_date !== serverTime.businessDate);

  const isMainSelected = selectedCanteen?.type === 'main';
  const mainSourceAvailable = canteens.some(
    (c) => c.type === 'main' && c.is_active && c.id !== selectedCanteen?.id,
  );
  const writeBlockedByLock = Boolean(selectedCanteen?.is_locked && profile?.role !== 'super_admin');
  const canCreateFromMain = !isMainSelected && mainSourceAvailable && !writeBlockedByLock;

  function handleRefresh() {
    void refetchCanteens();
    void suppliesQuery.refetch();
    void stockQuery.refetch();
  }

  return (
    <Screen
      collapsingTitle="Admin Supplies"
      collapsingSubtitle={`${selectedCanteen?.name ?? 'Canteen'} • ${formatDisplayDate(serverTime.businessDate)}`}
      headerRight={
        <View style={styles.headerRight}>
          <AdminCanteenPill />
          <AccountHeaderButton group="admin" />
        </View>
      }
      refreshing={suppliesQuery.isFetching}
      onRefresh={handleRefresh}
      footer={
        <StickyActionBar>
          <Button
            title={
              isMainSelected
                ? 'Select a Sub Canteen Above'
                : writeBlockedByLock
                  ? 'Canteen Locked'
                  : 'New Supply from Main Store'
            }
            variant="primary"
            size="primary"
            disabled={!canCreateFromMain}
            icon={<PackagePlus size={18} color="#FFFFFF" />}
            onPress={() => setCreateOpen(true)}
          />
        </StickyActionBar>
      }
    >
      {writeBlockedByLock && <LockBanner reason={selectedCanteen?.lock_reason} />}

      {isMainSelected && (
        <Card
          padding={12}
          style={{ backgroundColor: theme.colors.warningBg, borderColor: '#FDE68A' }}
        >
          <Text variant="small" style={{ color: theme.colors.warning, fontWeight: '600' }}>
            Switch to a sub canteen in the top-right pill to dispatch supplies from the Main Store.
          </Text>
        </Card>
      )}

      {suppliesQuery.isLoading ? (
        <SkeletonCardList count={3} />
      ) : suppliesQuery.isError ? (
        <ErrorState message="Unable to load supplies." onRetry={handleRefresh} />
      ) : (
        <>
          <SectionHeader title={`Today's Supplies (${todaySupplies.length})`} />
          {todaySupplies.length === 0 ? (
            <EmptyState
              icon={<PackagePlus size={22} color={theme.colors.textMuted} />}
              title="No supplies recorded today"
              message="Dispatch from Main Store or record a negative adjustment."
              actionTitle={canCreateFromMain ? 'New Supply' : undefined}
              onAction={() => setCreateOpen(true)}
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

      {createOpen && (
        <SupplyFormModal
          visible={createOpen}
          toCanteen={selectedCanteen}
          canteens={canteens}
          stockItems={stockItems}
          onlyMainSource
          onClose={() => setCreateOpen(false)}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
