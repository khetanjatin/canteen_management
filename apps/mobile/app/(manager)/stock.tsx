import { FlashList } from '@shopify/flash-list';
import { Package } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { AccountHeaderButton, TabHeader } from '@/components/layout/mobile-headers';
import { ItemMonthlySuppliesModal } from '@/components/manager/item-monthly-supplies-modal';
import { StockFilterHeader, StockItemCard } from '@/components/manager/stock-filter-header';
import { StockHistoryCard } from '@/components/manager/stock-history-card';
import { EmptyState, LockBanner, Screen } from '@/components/ui';
import { useCanteenByIdQuery, useCanteensQuery } from '@/hooks/use-canteen-queries';
import {
  useCanteenStockQuery,
  useCatalogLookupQuery,
  useOperationalThresholdsQuery,
  useStockHistoryByDateQuery,
} from '@/hooks/use-manager-queries';
import {
  buildDateChoicesFromServer,
  mergeAllItemsWithStock,
  type ManagerStockRow,
} from '@/lib/manager-helpers';
import { useAppTheme } from '@/lib/theme';
import { useAuth } from '@/providers/auth-provider';
import { useServerTime } from '@/providers/server-time-provider';

export default function ManagerStockScreen() {
  const theme = useAppTheme();
  const { profile } = useAuth();
  const serverTime = useServerTime();
  const canteenId = profile?.canteen_id;

  const canteenQuery = useCanteenByIdQuery(canteenId);
  const allCanteensQuery = useCanteensQuery();
  const thresholdsQuery = useOperationalThresholdsQuery();
  const catalogQuery = useCatalogLookupQuery();
  const stockQuery = useCanteenStockQuery(canteenId);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [lowOnly, setLowOnly] = useState(false);
  const [selectedHistoryDate, setSelectedHistoryDate] = useState<string | null>(null);
  const [modalItem, setModalItem] = useState<ManagerStockRow | null>(null);
  const [modalMonthYm, setModalMonthYm] = useState<string | null>(null);

  const effectiveHistoryDate = selectedHistoryDate ?? serverTime.businessDate;
  const historyQuery = useStockHistoryByDateQuery(canteenId, effectiveHistoryDate);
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
  const dateChoices = useMemo(
    () => buildDateChoicesFromServer(serverTime.businessDate, 30),
    [serverTime.businessDate],
  );
  const mergedRows = useMemo(
    () =>
      mergeAllItemsWithStock({
        catalog: catalogQuery.data ?? [],
        stockRows: stockQuery.data ?? [],
        historyRows: historyQuery.data ?? [],
        thresholds,
        trackStock: canteenQuery.data?.track_stock ?? true,
      }),
    [
      catalogQuery.data,
      stockQuery.data,
      historyQuery.data,
      thresholds,
      canteenQuery.data?.track_stock,
    ],
  );
  const categoryOptions = useMemo(() => {
    const names = Array.from(new Set(mergedRows.map((r) => r.category_name))).sort();
    return [{ value: 'ALL', label: 'All Items' }, ...names.map((n) => ({ value: n, label: n }))];
  }, [mergedRows]);
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedRows.filter((item) => {
      if (selectedCategory !== 'ALL' && item.category_name !== selectedCategory) return false;
      if (lowOnly && item.severity === 'ok') return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.name_hindi?.toLowerCase().includes(q) ?? false) ||
        item.category_name.toLowerCase().includes(q)
      );
    });
  }, [mergedRows, search, selectedCategory, lowOnly]);
  const alertCount = useMemo(
    () => mergedRows.filter((r) => r.severity === 'low' || r.severity === 'critical').length,
    [mergedRows],
  );

  function handleRefresh() {
    void canteenQuery.refetch();
    void catalogQuery.refetch();
    void stockQuery.refetch();
    void historyQuery.refetch();
  }

  const isLoading = catalogQuery.isLoading || stockQuery.isLoading;

  return (
    <Screen
      scroll={false}
      header={
        <TabHeader
          title="Stock"
          subtitle={`${canteenQuery.data?.name ?? 'Canteen'} • ${canteenQuery.data?.track_stock === false ? 'Main Canteen (Untracked)' : `${alertCount} low/critical`}`}
          right={<AccountHeaderButton group="manager" />}
        />
      }
    >
      <FlashList
        data={isLoading || catalogQuery.isError || stockQuery.isError ? [] : filteredRows}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={stockQuery.isFetching || historyQuery.isFetching}
            onRefresh={handleRefresh}
            tintColor={theme.tokens.colors.accent.solid}
            colors={[theme.tokens.colors.accent.solid]}
          />
        }
        ListHeaderComponent={
          <StockFilterHeader
            banner={
              canteenQuery.data?.is_locked ? (
                <LockBanner reason={canteenQuery.data.lock_reason} />
              ) : undefined
            }
            search={search}
            onSearchChange={setSearch}
            categoryOptions={categoryOptions}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            lowFilter={{
              totalCount: mergedRows.length,
              alertCount,
              lowOnly,
              onChange: setLowOnly,
            }}
            isLoading={isLoading}
            isError={catalogQuery.isError || stockQuery.isError}
            errorMessage="Unable to load stock balances."
            onRetry={handleRefresh}
          />
        }
        renderItem={({ item }) => (
          <StockItemCard
            item={item}
            onPress={() => {
              setModalMonthYm(serverTime.businessDate.slice(0, 7));
              setModalItem(item);
            }}
          />
        )}
        ListEmptyComponent={
          !isLoading && !catalogQuery.isError && !stockQuery.isError ? (
            <EmptyState
              icon={<Package size={22} color={theme.colors.textMuted} />}
              title="No matching items"
              message="Try clearing the search query or switching category filter."
              actionTitle={
                search || selectedCategory !== 'ALL' || lowOnly ? 'Reset Filters' : undefined
              }
              onAction={() => {
                setSearch('');
                setSelectedCategory('ALL');
                setLowOnly(false);
              }}
            />
          ) : null
        }
        ListFooterComponent={
          <View style={styles.footerBlock}>
            <StockHistoryCard
              dateChoices={dateChoices}
              selectedDate={effectiveHistoryDate}
              todayDate={serverTime.businessDate}
              onSelectDate={setSelectedHistoryDate}
              historyRows={historyQuery.data ?? []}
              catalog={catalogQuery.data ?? []}
              loading={historyQuery.isLoading}
            />
          </View>
        }
      />
      <ItemMonthlySuppliesModal
        visible={Boolean(modalItem)}
        item={modalItem}
        canteenId={canteenId}
        todayBusinessDate={serverTime.businessDate}
        monthYm={modalMonthYm ?? serverTime.businessDate.slice(0, 7)}
        onSelectMonth={setModalMonthYm}
        canteens={allCanteensQuery.data ?? []}
        onClose={() => setModalItem(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  listContent: { padding: 16, paddingBottom: 32 },
  footerBlock: { marginTop: 8 },
});
