import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Canteen } from '@gla-canteen/shared';
import { VerifySaleModal } from '@/components/admin/verify-sale-modal';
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

export function CanteenSalesPane({
  canteenId,
  canteen,
}: {
  canteenId: string | null;
  canteen: Canteen | null | undefined;
}) {
  const { profile, refreshProfile } = useAuth();
  const { refetchCanteens } = useAdminCanteen();
  const serverTime = useServerTime();
  const isAdminPlus = profile?.role === 'admin' || profile?.role === 'super_admin';

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [verifyOpen, setVerifyOpen] = useState(false);

  const thresholdsQuery = useOperationalThresholdsQuery();
  const catalogQuery = useCatalogLookupQuery();
  const stockQuery = useCanteenStockQuery(canteenId);
  const salesQuery = useManagerSalesQuery(canteenId, serverTime.businessDate);

  const todayDate = serverTime.businessDate;
  const activeDate = selectedDate ?? todayDate;
  const isToday = activeDate === todayDate;
  const dateChoices = useMemo(() => buildDateChoicesFromServer(todayDate, 30), [todayDate]);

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

  const sales = salesQuery.data ?? [];
  const selectedSale = sales.find((s) => s.business_date === activeDate) ?? null;
  const todaySale = sales.find((s) => s.business_date === todayDate) ?? null;
  const yesterdaySale = sales.find((s) => s.business_date === shiftIsoDate(todayDate, -1)) ?? null;

  const locked = Boolean(canteen?.is_locked);
  const todayVerified = Boolean(todaySale?.verified_at);
  const managerCanEditToday = Boolean(canteen) && !locked && !todayVerified;

  const adminCanEditToday = canAdminEditTodaySale({
    role: profile?.role,
    isToday,
    canteenLocked: locked,
  });

  const verifyState = getVerificationActionState({
    role: profile?.role,
    sale: selectedSale,
    todayBusinessDate: todayDate,
  });

  function handleRefresh() {
    void refreshProfile();
    void refetchCanteens();
    void salesQuery.refetch();
    void stockQuery.refetch();
    void serverTime.refreshServerTime();
  }

  const footerNode = isAdminPlus ? (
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
  ) : (
    <StickyActionBar>
      {locked ? (
        <Text variant="small" tone="warning" style={styles.footerNote}>
          Canteen is locked. Ask Super Admin to unlock before editing today&apos;s sale.
        </Text>
      ) : todayVerified ? (
        <Text variant="small" tone="success" style={styles.footerNote}>
          Today&apos;s sale is verified and locked for edits.
        </Text>
      ) : (
        <Button
          title={todaySale ? "Edit Today's Sale" : "Enter Today's Sale"}
          variant="primary"
          size="primary"
          disabled={!managerCanEditToday}
          onPress={() => setEditorOpen(true)}
        />
      )}
    </StickyActionBar>
  );

  return (
    <Screen
      edges={[]}
      refreshing={salesQuery.isFetching || stockQuery.isFetching}
      onRefresh={handleRefresh}
      footer={footerNode}
    >
      {locked && <LockBanner reason={canteen?.lock_reason} />}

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
              <View style={styles.summaryLeft}>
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
            todayDate={todayDate}
            onSelectDate={setSelectedDate}
          />

          <SaleDayDetail
            sale={selectedSale}
            selectedDate={activeDate}
            isToday={isToday}
            canteenLocked={locked}
            catalog={catalogQuery.data ?? []}
            yesterdayNextAdjustment={yesterdaySale ? Number(yesterdaySale.next_day_adjustment) : 0}
            yesterdayNextReason={yesterdaySale?.next_day_reason ?? null}
            allowEditWhenLocked={profile?.role === 'super_admin'}
            allowEditVerified={isAdminPlus ? adminCanEditToday : false}
            editButtonTitle={
              isAdminPlus
                ? selectedSale
                  ? "Admin Edit Today's Sale"
                  : "Create Today's Sale"
                : undefined
            }
            onEditToday={() => setEditorOpen(true)}
          />
        </>
      )}

      {editorOpen && (
        <SaleEditorModal
          key={canteen?.id ?? 'none'}
          visible={editorOpen}
          canteen={canteen ?? null}
          existingTodaySale={todaySale}
          yesterdayNextAdjustment={yesterdaySale ? Number(yesterdaySale.next_day_adjustment) : 0}
          yesterdayNextReason={yesterdaySale?.next_day_reason ?? null}
          stockItems={stockItems}
          paymentTolerance={thresholds.payment_tolerance}
          onClose={() => setEditorOpen(false)}
        />
      )}

      {isAdminPlus && verifyOpen && selectedSale && canteenId && (
        <VerifySaleModal
          key={selectedSale.id + verifyState.mode}
          visible={verifyOpen}
          mode={verifyState.mode === 'reverify' ? 'reverify' : 'verify'}
          canteenId={canteenId}
          sale={selectedSale}
          onClose={() => setVerifyOpen(false)}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaryCard: { gap: 12 },
  summaryLeft: { flex: 1, gap: 2 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  kicker: { fontWeight: '600', letterSpacing: 0.6 },
  tilesRow: { flexDirection: 'row', gap: 8 },
  footerNote: { textAlign: 'center', fontWeight: '600' },
});
