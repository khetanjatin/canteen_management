import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AdminCanteenPill } from '@/components/admin/admin-canteen-selector';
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
import { useCanteenByIdQuery } from '@/hooks/use-canteen-queries';
import {
  useCanteenStockQuery,
  useCatalogLookupQuery,
  useManagerSalesQuery,
  useOperationalThresholdsQuery,
} from '@/hooks/use-manager-queries';
import {
  buildDateChoicesFromServer,
  mergeAllItemsWithStock,
  shiftIsoDate,
} from '@/lib/manager-helpers';
import { formatDisplayDate, formatInrMoney } from '@/lib/theme';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { useAuth } from '@/providers/auth-provider';
import { useServerTime } from '@/providers/server-time-provider';

export default function ManagerSalesScreen() {
  const { profile, refreshProfile } = useAuth();
  const { selectedCanteenId, selectedCanteen, canSwitchCanteen, refetchCanteens } =
    useAdminCanteen();
  const serverTime = useServerTime();
  const canteenId = profile?.canteen_id ?? selectedCanteenId;

  const canteenQuery = useCanteenByIdQuery(canteenId);
  const thresholdsQuery = useOperationalThresholdsQuery();
  const catalogQuery = useCatalogLookupQuery();
  const stockQuery = useCanteenStockQuery(canteenId);
  const salesQuery = useManagerSalesQuery(canteenId, serverTime.businessDate);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  const todayDate = serverTime.businessDate;
  const activeDate = selectedDate ?? todayDate;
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

  const canteen = selectedCanteen ?? canteenQuery.data;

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

  const salesByDate = useMemo(
    () => new Map((salesQuery.data ?? []).map((s) => [s.business_date, s])),
    [salesQuery.data],
  );

  const selectedSale = salesByDate.get(activeDate) ?? null;
  const todaySale = salesByDate.get(todayDate) ?? null;
  const yesterdaySale = salesByDate.get(shiftIsoDate(todayDate, -1)) ?? null;

  const locked = Boolean(canteen?.is_locked);
  const todayVerified = Boolean(todaySale?.verified_at);
  const canEditToday = Boolean(canteen) && !locked && !todayVerified;

  function handleRefresh() {
    void refreshProfile();
    void refetchCanteens();
    void canteenQuery.refetch();
    void stockQuery.refetch();
    void salesQuery.refetch();
    void serverTime.refreshServerTime();
  }

  return (
    <Screen
      collapsingTitle="Sales"
      collapsingSubtitle={
        canteen ? `${canteen.name} • ${formatDisplayDate(todayDate)}` : formatDisplayDate(todayDate)
      }
      headerRight={
        <View style={styles.headerRight}>
          {canSwitchCanteen ? <AdminCanteenPill /> : null}
          <AccountHeaderButton group="manager" />
        </View>
      }
      refreshing={salesQuery.isFetching || stockQuery.isFetching}
      onRefresh={handleRefresh}
      footer={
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
              disabled={!canEditToday}
              onPress={() => setEditorOpen(true)}
            />
          )}
        </StickyActionBar>
      }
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
            isToday={activeDate === todayDate}
            canteenLocked={locked}
            catalog={catalogQuery.data ?? []}
            yesterdayNextAdjustment={Number(yesterdaySale?.next_day_adjustment ?? 0)}
            yesterdayNextReason={yesterdaySale?.next_day_reason ?? null}
            onEditToday={() => setEditorOpen(true)}
          />
        </>
      )}

      {editorOpen && canteen && (
        <SaleEditorModal
          key={canteen.id}
          visible={editorOpen}
          canteen={canteen}
          existingTodaySale={todaySale}
          yesterdayNextAdjustment={Number(yesterdaySale?.next_day_adjustment ?? 0)}
          yesterdayNextReason={yesterdaySale?.next_day_reason ?? null}
          stockItems={stockItems}
          paymentTolerance={thresholds.payment_tolerance}
          onClose={() => setEditorOpen(false)}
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
  summaryLeft: { flex: 1, gap: 2 },
  kicker: { fontWeight: '600', letterSpacing: 0.6 },
  tilesRow: { flexDirection: 'row', gap: 8 },
  footerNote: { textAlign: 'center', paddingVertical: 4 },
});
