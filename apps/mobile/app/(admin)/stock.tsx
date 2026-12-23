import { FlashList } from '@shopify/flash-list';
import { Package } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { AdjustStockModal } from '@/components/admin/adjust-stock-modal';
import { AdminCanteenPill } from '@/components/admin/admin-canteen-selector';
import { AccountHeaderButton, TabHeader } from '@/components/layout/mobile-headers';
import { ItemMonthlySuppliesModal } from '@/components/manager/item-monthly-supplies-modal';
import { StockFilterHeader, StockItemCard } from '@/components/manager/stock-filter-header';
import { StockHistoryCard } from '@/components/manager/stock-history-card';
import { Card, EmptyState, LockBanner, Screen, Text } from '@/components/ui';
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
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { useAuth } from '@/providers/auth-provider';
import { useServerTime } from '@/providers/server-time-provider';

export default function AdminStockScreen() {
  const theme = useAppTheme();
  const { profile } = useAuth();
  const serverTime = useServerTime();
  const { canteens, selectedCanteen, selectedCanteenId, refetchCanteens } = useAdminCanteen();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedHistoryDate, setSelectedHistoryDate] = useState<string | null>(null);
  const [modalItem, setModalItem] = useState<ManagerStockRow | null>(null);
  const [adjustItem, setAdjustItem] = useState<ManagerStockRow | null>(null);
  const [modalMonthYm, setModalMonthYm] = useState<string | null>(null);

  const thresholdsQuery = useOperationalThresholdsQuery();
  const catalogQuery = useCatalogLookupQuery();
  const stockQuery = useCanteenStockQuery(selectedCanteenId);
  const activeHistoryDate = selectedHistoryDate ?? serverTime.businessDate;
  const historyQuery = useStockHistoryByDateQuery(selectedCanteenId, activeHistoryDate);
  const dateChoices = useMemo(
    () => buildDateChoicesFromServer(serverTime.businessDate, 30),
    [serverTime.businessDate],
  );
  const stockRows = useMemo(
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
  const categoryOptions = useMemo(() => {
    const names = Array.from(new Set(stockRows.map((r) => r.category_name))).sort();
    return [{ value: 'ALL', label: 'All Items' }, ...names.map((n) => ({ value: n, label: n }))];
  }, [stockRows]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockRows.filter((row) => {
      if (selectedCategory !== 'ALL' && row.category_name !== selectedCategory) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        (row.name_hindi ?? '').toLowerCase().includes(q) ||
        row.category_name.toLowerCase().includes(q)
      );
    });
  }, [stockRows, search, selectedCategory]);

  const canAttemptAdjust =
    Boolean(selectedCanteen?.track_stock) &&
    (!selectedCanteen?.is_locked || profile?.role === 'super_admin');

  function handleRefresh() {
    void refetchCanteens();
    void stockQuery.refetch();
    void historyQuery.refetch();
    void catalogQuery.refetch();
  }

  const isLoading = catalogQuery.isLoading || stockQuery.isLoading;

  return (
    <Screen
      scroll={false}
      header={
        <TabHeader
          title="Admin Stock"
          subtitle={`${selectedCanteen?.name ?? 'Canteen'} • ${filtered.length} items`}
          right={
            <View style={styles.headerRight}>
              <AdminCanteenPill />
              <AccountHeaderButton group="admin" />
            </View>
          }
        />
      }
    >
      <FlashList
        data={isLoading || stockQuery.isError ? [] : filtered}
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
              <>
                {selectedCanteen?.is_locked && <LockBanner reason={selectedCanteen.lock_reason} />}
                {selectedCanteen && !selectedCanteen.track_stock && (
                  <Card
                    padding={12}
                    style={{ backgroundColor: theme.colors.warningBg, borderColor: '#FDE68A' }}
                  >
                    <Text
                      variant="small"
                      style={{ color: theme.colors.warning, fontWeight: '600' }}
                    >
                      {selectedCanteen.name} does not track stock. Switch to a sub canteen to view
                      or adjust balances.
                    </Text>
                  </Card>
                )}
              </>
            }
            search={search}
            onSearchChange={setSearch}
            categoryOptions={categoryOptions}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            isLoading={isLoading}
            isError={stockQuery.isError}
            errorMessage="Unable to load stock."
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
            onAdjust={canAttemptAdjust ? () => setAdjustItem(item) : undefined}
          />
        )}
        ListEmptyComponent={
          !isLoading && !stockQuery.isError ? (
            <EmptyState
              icon={<Package size={22} color={theme.colors.textMuted} />}
              title="No matching items"
              message="Try adjusting your search or category filter."
              actionTitle={search || selectedCategory !== 'ALL' ? 'Reset Filters' : undefined}
              onAction={() => {
                setSearch('');
                setSelectedCategory('ALL');
              }}
            />
          ) : null
        }
        ListFooterComponent={
          <View style={styles.footerBlock}>
            <StockHistoryCard
              dateChoices={dateChoices}
              selectedDate={activeHistoryDate}
              todayDate={serverTime.businessDate}
              onSelectDate={setSelectedHistoryDate}
              historyRows={historyQuery.data ?? []}
              catalog={catalogQuery.data ?? []}
              loading={historyQuery.isFetching}
            />
          </View>
        }
      />
      <ItemMonthlySuppliesModal
        visible={Boolean(modalItem)}
        item={modalItem}
        canteenId={selectedCanteenId}
        todayBusinessDate={serverTime.businessDate}
        monthYm={modalMonthYm ?? serverTime.businessDate.slice(0, 7)}
        onSelectMonth={setModalMonthYm}
        canteens={canteens}
        onClose={() => setModalItem(null)}
      />
      {adjustItem && (
        <AdjustStockModal
          key={adjustItem.id}
          visible={Boolean(adjustItem)}
          canteen={selectedCanteen}
          item={adjustItem}
          onClose={() => setAdjustItem(null)}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  listContent: { padding: 16, paddingBottom: 32 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footerBlock: { marginTop: 8 },
});
