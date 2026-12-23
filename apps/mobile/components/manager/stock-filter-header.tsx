import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Badge,
  Button,
  Card,
  Chip,
  ChipRow,
  ErrorState,
  ListRow,
  SearchBar,
  SkeletonCardList,
} from '@/components/ui';
import type { ManagerStockRow } from '@/lib/manager-helpers';
import { formatInrMoney, useAppTheme } from '@/lib/theme';

export function StockFilterHeader({
  banner,
  search,
  onSearchChange,
  categoryOptions,
  selectedCategory,
  onSelectCategory,
  lowFilter,
  isLoading,
  isError,
  errorMessage,
  onRetry,
}: {
  banner?: ReactNode;
  search: string;
  onSearchChange: (val: string) => void;
  categoryOptions: { value: string; label: string }[];
  selectedCategory: string;
  onSelectCategory: (val: string) => void;
  lowFilter?: {
    totalCount: number;
    alertCount: number;
    lowOnly: boolean;
    onChange: (lowOnly: boolean) => void;
  };
  isLoading: boolean;
  isError: boolean;
  errorMessage: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.headerBlock}>
      {banner}

      <SearchBar
        value={search}
        onChangeText={onSearchChange}
        placeholder="Search items, Hindi name, or category..."
      />

      <ChipRow>
        {categoryOptions.map((opt) => (
          <Chip
            key={opt.value}
            label={opt.label}
            selected={selectedCategory === opt.value}
            onPress={() => onSelectCategory(opt.value)}
          />
        ))}
      </ChipRow>

      {lowFilter && lowFilter.alertCount > 0 && (
        <ChipRow>
          <Chip
            label={`All (${lowFilter.totalCount})`}
            selected={!lowFilter.lowOnly}
            onPress={() => lowFilter.onChange(false)}
          />
          <Chip
            label={`Low & Critical (${lowFilter.alertCount})`}
            selected={lowFilter.lowOnly}
            onPress={() => lowFilter.onChange(true)}
          />
        </ChipRow>
      )}

      {isLoading && <SkeletonCardList count={4} />}
      {isError && <ErrorState message={errorMessage} onRetry={onRetry} />}
    </View>
  );
}

export function StockItemCard({
  item,
  onPress,
  onAdjust,
}: {
  item: ManagerStockRow;
  onPress: () => void;
  onAdjust?: () => void;
}) {
  const theme = useAppTheme();
  const badgeTone =
    item.stock_mode === 'meter'
      ? 'info'
      : item.severity === 'critical'
        ? 'danger'
        : item.severity === 'low'
          ? 'warning'
          : 'success';
  const badgeLabel =
    item.stock_mode === 'meter'
      ? 'Meter'
      : item.severity === 'ok'
        ? 'OK'
        : item.severity === 'critical'
          ? 'Critical'
          : 'Low';

  return (
    <Card padding={0} style={styles.itemCard}>
      <ListRow
        padded
        title={item.name_hindi ? `${item.name} (${item.name_hindi})` : item.name}
        subtitle={`${item.category_name} · MRP ${formatInrMoney(item.mrp)}`}
        rightValue={
          item.stock_mode === 'meter' ? String(item.quantity) : `${item.quantity} ${item.unit_abbr}`
        }
        badge={<Badge label={badgeLabel} tone={badgeTone} />}
        chevron={!onAdjust}
        onPress={onPress}
      />
      {onAdjust && (
        <View style={[styles.adjustBar, { borderTopColor: theme.colors.border }]}>
          <Badge label="Tap row for monthly supplies" tone="neutral" />
          <Button title="Adjust Stock" variant="ghost" size="compact" onPress={onAdjust} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerBlock: { gap: 10, marginBottom: 12 },
  itemCard: { marginBottom: 10, overflow: 'hidden' },
  adjustBar: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
