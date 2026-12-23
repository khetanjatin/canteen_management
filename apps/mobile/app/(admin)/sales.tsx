import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AdminCanteenPill } from '@/components/admin/admin-canteen-selector';
import { VerifySaleModal } from '@/components/admin/verify-sale-modal';
import { AccountHeaderButton } from '@/components/layout/mobile-headers';
import { SaleDayDetail } from '@/components/manager/sale-day-detail';
import { SaleEditorModal } from '@/components/manager/sale-editor-modal';
import {
  Badge,
  Button,
  Card,
  DatePillStrip,
  ErrorState,
  LockBanner,
  Screen,
  SkeletonCardList,
  StatTile,
  StickyActionBar,
  Text,
} from '@/components/ui';
import {
  useCanteenStockQuery,
  useCatalogLookupQuery,
  useManagerSalesQuery,
  useOperationalThresholdsQuery,
} from '@/hooks/use-manager-queries';
import { canAdminEditTodaySale, getVerificationActionState } from '@/lib/admin-helpers';
import {
  buildDateChoicesFromServer,
  mergeAllItemsWithStock,
  shiftIsoDate,
} from '@/lib/manager-helpers';
import { formatDisplayDate, formatInrMoney } from '@/lib/theme';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { useAuth } from '@/providers/auth-provider';
import { useServerTime } from '@/providers/server-time-provider';

export default function AdminSalesScreen() {
  const { profile } = useAuth();
  const serverTime = useServerTime();
  const { selectedCanteen, selectedCanteenId, refetchCanteens } = useAdminCanteen();

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);

  const thresholdsQuery = useOperationalThresholdsQuery();
  const catalogQuery = useCatalogLookupQuery();
  const stockQuery = useCanteenStockQuery(selectedCanteenId);
  const salesQuery = useManagerSalesQuery(selectedCanteenId, serverTime.businessDate);

  const activeDate = selectedDate ?? serverTime.businessDate;
  const isToday = activeDate === serverTime.businessDate;
  const dateChoices = useMemo(
    () => buildDateChoicesFromServer(serverTime.businessDate, 30),
    [serverTime.businessDate],
  );

  const sales = salesQuery.data ?? [];
  const selectedSale = sales.find((s) => s.business_date === activeDate) ?? null;
  const todaySale = sales.find((s) => s.business_date === serverTime.businessDate) ?? null;
  const yesterdaySale =
    sales.find((s) => s.business_date === shiftIsoDate(serverTime.businessDate, -1)) ?? null;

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

  const canEditToday = canAdminEditTodaySale({
    role: profile?.role,
    isToday,
    canteenLocked: Boolean(selectedCanteen?.is_locked),
  });

  const verifyState = getVerificationActionState({
    role: profile?.role,
    sale: selectedSale,
    todayBusinessDate: serverTime.businessDate,
  });

  function handleRefresh() {
    void refetchCanteens();
    void salesQuery.refetch();
    void stockQuery.refetch();
  }

  return (
    <Screen
      collapsingTitle="Admin Sales"
      collapsingSubtitle={`${selectedCanteen?.name ?? 'Canteen'} • ${formatDisplayDate(activeDate)}`}
      headerRight={
        <View style={styles.headerRight}>
          <AdminCanteenPill />
          <AccountHeaderButton group="admin" />
        </View>
      }
      refreshing={salesQuery.isFetching}
      onRefresh={handleRefresh}
      footer={
        selectedSale ? (
          <StickyActionBar>
            <Button
              title={verifyState.label}
              variant={verifyState.mode === 'verify' ? 'primary' : 'secondary'}
              size="primary"
              disabled={!verifyState.allowed}
              onPress={() => setVerifyOpen(true)}
            />
          </StickyActionBar>
        ) : undefined
      }
    >
      {selectedCanteen?.is_locked && <LockBanner reason={selectedCanteen.lock_reason} />}

      {salesQuery.isLoading ? (
        <SkeletonCardList count={3} />
      ) : salesQuery.isError ? (
        <ErrorState
          message={
            salesQuery.error instanceof Error ? salesQuery.error.message : 'Unable to load sales'
          }
          onRetry={handleRefresh}
        />
      ) : (
        <>
          <Card padding={14} style={styles.summaryCard}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="caption" tone="muted" style={styles.kicker}>
                  {formatDisplayDate(activeDate).toUpperCase()}
                </Text>
                <Text variant="display" tabular>
                  {formatInrMoney(selectedSale?.total_amount ?? 0)}
                </Text>
              </View>
              <Badge
                label={
                  selectedSale?.verified_at ? 'Verified' : selectedSale ? 'Recorded' : 'No Entry'
                }
                tone={selectedSale?.verified_at ? 'success' : selectedSale ? 'accent' : 'neutral'}
              />
            </View>
            <View style={styles.tilesRow}>
              <StatTile label="Cash" value={formatInrMoney(selectedSale?.cash_amount ?? 0)} />
              <StatTile label="Online" value={formatInrMoney(selectedSale?.online_amount ?? 0)} />
              <StatTile label="Other" value={formatInrMoney(selectedSale?.other_amount ?? 0)} />
            </View>
          </Card>

          <DatePillStrip
            dates={dateChoices}
            selectedDate={activeDate}
            todayDate={serverTime.businessDate}
            onSelectDate={setSelectedDate}
          />

          <SaleDayDetail
            sale={selectedSale}
            selectedDate={activeDate}
            isToday={isToday}
            canteenLocked={Boolean(selectedCanteen?.is_locked)}
            catalog={catalogQuery.data ?? []}
            yesterdayNextAdjustment={yesterdaySale ? Number(yesterdaySale.next_day_adjustment) : 0}
            yesterdayNextReason={yesterdaySale?.next_day_reason ?? null}
            allowEditWhenLocked={profile?.role === 'super_admin'}
            allowEditVerified={canEditToday}
            editButtonTitle={selectedSale ? "Admin Edit Today's Sale" : "Create Today's Sale"}
            onEditToday={() => setEditorOpen(true)}
          />
        </>
      )}

      {editorOpen && (
        <SaleEditorModal
          key={selectedCanteen?.id ?? 'none'}
          visible={editorOpen}
          canteen={selectedCanteen}
          existingTodaySale={todaySale}
          yesterdayNextAdjustment={yesterdaySale ? Number(yesterdaySale.next_day_adjustment) : 0}
          yesterdayNextReason={yesterdaySale?.next_day_reason ?? null}
          stockItems={stockItems}
          paymentTolerance={thresholdsQuery.data?.payment_tolerance ?? 1}
          onClose={() => setEditorOpen(false)}
        />
      )}

      {verifyOpen && selectedSale && selectedCanteenId && (
        <VerifySaleModal
          key={selectedSale.id + verifyState.mode}
          visible={verifyOpen}
          mode={verifyState.mode === 'reverify' ? 'reverify' : 'verify'}
          canteenId={selectedCanteenId}
          sale={selectedSale}
          onClose={() => setVerifyOpen(false)}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryCard: { gap: 12 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  kicker: { fontWeight: '600', letterSpacing: 0.6 },
  tilesRow: { flexDirection: 'row', gap: 8 },
});
