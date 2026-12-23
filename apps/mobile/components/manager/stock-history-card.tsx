import { View } from 'react-native';
import type { StockHistory } from '@gla-canteen/shared';
import { Card, DatePillStrip, ListRow, Skeleton, Text } from '@/components/ui';
import type { CatalogItemView } from '@/lib/manager-helpers';
import { formatDisplayDate } from '@/lib/theme';

export function StockHistoryCard({
  dateChoices,
  selectedDate,
  todayDate,
  onSelectDate,
  historyRows,
  catalog,
  loading,
}: {
  dateChoices: readonly string[];
  selectedDate: string;
  todayDate: string;
  onSelectDate: (date: string) => void;
  historyRows: readonly StockHistory[];
  catalog: readonly CatalogItemView[];
  loading: boolean;
}) {
  const catalogMap = new Map(catalog.map((c) => [c.id, c]));

  return (
    <Card>
      <View>
        <Text variant="title">30-Day Stock History</Text>
        <Text variant="caption" tone="secondary">
          {formatDisplayDate(selectedDate)}
        </Text>
      </View>

      <DatePillStrip
        dates={dateChoices}
        selectedDate={selectedDate}
        todayDate={todayDate}
        onSelectDate={onSelectDate}
      />

      {loading ? (
        <View style={{ gap: 8, paddingVertical: 6 }}>
          <Skeleton height={16} width="70%" />
          <Skeleton height={16} width="55%" />
        </View>
      ) : historyRows.length === 0 ? (
        <Text variant="small" tone="secondary" style={{ paddingVertical: 8 }}>
          No stock movements recorded on {formatDisplayDate(selectedDate)}.
        </Text>
      ) : (
        <View>
          {historyRows.map((h, idx) => {
            const item = catalogMap.get(h.item_id);
            const noteLine = h.adjustment_description ? ` · ${h.adjustment_description}` : '';
            return (
              <ListRow
                key={`${h.canteen_id}:${h.item_id}`}
                title={item?.name ?? h.item_id.slice(0, 8)}
                subtitle={`Open ${h.opening_stock} · Recv ${h.received_stock} · Sold ${h.sold_stock} · Adj ${h.adjusted_stock}${noteLine}`}
                rightValue={`${h.closing_stock}`}
                rightSubtitle={item?.unit_abbr ?? ''}
                divider={idx < historyRows.length - 1}
              />
            );
          })}
        </View>
      )}
    </Card>
  );
}
