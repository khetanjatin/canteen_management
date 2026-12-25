import { PackagePlus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import type { Canteen } from '@gla-canteen/shared';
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
import { useCanteensQuery } from '@/hooks/use-canteen-queries';
import {
  useCanteenStockQuery,
  useCatalogLookupQuery,
  useManagerSuppliesQuery,
  useOperationalThresholdsQuery,
} from '@/hooks/use-manager-queries';
import { mergeAllItemsWithStock } from '@/lib/manager-helpers';
import { useAppTheme } from '@/lib/theme';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { useAuth } from '@/providers/auth-provider';
import { useServerTime } from '@/providers/server-time-provider';

export function CanteenSuppliesPane({
  canteenId,
  canteen,
}: {
  canteenId: string | null;
  canteen: Canteen | null | undefined;
}) {
  const theme = useAppTheme();
  const { profile } = useAuth();
  const { refetchCanteens } = useAdminCanteen();
  const serverTime = useServerTime();
  const isAdminPlus = profile?.role === 'admin' || profile?.role === 'super_admin';

  const allCanteensQuery = useCanteensQuery();
  const thresholdsQuery = useOperationalThresholdsQuery();
  const catalogQuery = useCatalogLookupQuery();
  const stockQuery = useCanteenStockQuery(canteenId);
  const canteens = allCanteensQuery.data ?? [];

  const suppliesQuery = useManagerSuppliesQuery({
    canteenId,
    todayBusinessDate: serverTime.businessDate,
    canteens,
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

  const stockItems = useMemo(
    () =>
      mergeAllItemsWithStock({
        catalog: catalogQuery.data ?? [],
        stockRows: stockQuery.data ?? [],
        thresholds,
        trackStock: Boolean(canteen?.track_stock ?? true),
      }),
    [catalogQuery.data, stockQuery.data, thresholds, canteen?.track_stock],
  );

  const supplies = suppliesQuery.data ?? [];
  const todaySupplies = supplies.filter((s) => s.business_date === serverTime.businessDate);
  const recentSupplies = supplies.filter((s) => s.business_date !== serverTime.businessDate);

  const isMainSelected = canteen?.type === 'main';
  const mainSourceAvailable = canteens.some(
    (c) => c.type === 'main' && c.is_active && c.id !== canteen?.id,
  );
  const writeBlockedByLock = Boolean(canteen?.is_locked && profile?.role !== 'super_admin');
  const canCreate = isAdminPlus
    ? !isMainSelected && mainSourceAvailable && !writeBlockedByLock
    : !writeBlockedByLock;

  function handleRefresh() {
    void refetchCanteens();
    void suppliesQuery.refetch();
    void stockQuery.refetch();
  }

  return (
    <Screen
      edges={[]}
      refreshing={suppliesQuery.isFetching || stockQuery.isFetching}
      onRefresh={handleRefresh}
      footer={
        <StickyActionBar>
          {writeBlockedByLock && !isAdminPlus ? (
            <Text variant="small" tone="warning" style={styles.footerText}>
              Canteen is locked. Ask Super Admin to unlock before recording supplies.
            </Text>
          ) : (
            <Button
              title={
                isAdminPlus
                  ? isMainSelected
                    ? 'Select a Sub Canteen Above'
                    : writeBlockedByLock
                      ? 'Canteen Locked'
                      : 'New Supply from Main Store'
                  : 'Add Supply / Correction'
              }
              variant="primary"
              size="primary"
              disabled={!canCreate}
              icon={<PackagePlus size={18} color="#FFFFFF" />}
              onPress={() => setFormOpen(true)}
            />
          )}
        </StickyActionBar>
      }
    >
      {writeBlockedByLock && <LockBanner reason={canteen?.lock_reason} />}

      {isAdminPlus && isMainSelected ? (
        <Card
          padding={12}
          style={{ backgroundColor: theme.colors.warningBg, borderColor: '#FDE68A' }}
        >
          <Text variant="small" style={{ color: theme.colors.warning, fontWeight: '600' }}>
            Switch to a sub canteen above to dispatch supplies from the Main Store.
          </Text>
        </Card>
      ) : null}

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
              message="Dispatch from Main Store or post a negative correction."
              actionTitle={canCreate ? 'Add Supply' : undefined}
              onAction={() => setFormOpen(true)}
            />
          ) : (
            todaySupplies.map((supply) => <SupplyCard key={supply.id} supply={supply} isToday />)
          )}

          {recentSupplies.length > 0 ? (
            <>
              <SectionHeader title={`Recent 30 Days (${recentSupplies.length})`} />
              {recentSupplies.map((supply) => (
                <SupplyCard key={supply.id} supply={supply} isToday={false} />
              ))}
            </>
          ) : null}
        </>
      )}

      {formOpen && (
        <SupplyFormModal
          key={canteen?.id ?? 'none'}
          visible={formOpen}
          toCanteen={canteen ?? null}
          canteens={canteens}
          stockItems={stockItems}
          onlyMainSource={isAdminPlus}
          onClose={() => setFormOpen(false)}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  footerText: { textAlign: 'center', fontWeight: '600' },
});
