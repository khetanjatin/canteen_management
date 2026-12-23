import { StyleSheet, View } from 'react-native';
import type { Canteen } from '@gla-canteen/shared';
import {
  Badge,
  BottomSheet,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  ListRow,
  Skeleton,
  StatTile,
  Text,
} from '@/components/ui';
import { useItemMonthlySuppliesQuery } from '@/hooks/use-manager-queries';
import { buildMonthChoicesFromServer, type ManagerStockRow } from '@/lib/manager-helpers';
import { formatDisplayDate, formatInrMoney, useAppTheme } from '@/lib/theme';

export function ItemMonthlySuppliesModal({
  visible,
  item,
  canteenId,
  todayBusinessDate,
  monthYm,
  onSelectMonth,
  canteens,
  onClose,
}: {
  visible: boolean;
  item: ManagerStockRow | null;
  canteenId: string | null | undefined;
  todayBusinessDate: string;
  monthYm: string;
  onSelectMonth: (monthYm: string) => void;
  canteens: readonly Canteen[];
  onClose: () => void;
}) {
  const theme = useAppTheme();
  const monthChoices = buildMonthChoicesFromServer(todayBusinessDate, 6);

  const query = useItemMonthlySuppliesQuery({
    canteenId,
    itemId: visible && item ? item.id : null,
    monthYm,
    canteens,
  });

  const rows = query.data ?? [];
  const totalIn = rows
    .filter((r) => r.direction === 'inbound' && r.quantity > 0)
    .reduce((acc, r) => acc + r.quantity, 0);
  const totalCorrections = rows
    .filter((r) => r.quantity < 0)
    .reduce((acc, r) => acc + r.quantity, 0);
  const netInbound = rows
    .filter((r) => r.direction === 'inbound')
    .reduce((acc, r) => acc + r.quantity, 0);

  // Mini daily bar chart across recent entries for quick visual context
  const chartBars = rows.slice(0, 14).reverse();
  const maxAbsQty = Math.max(1, ...chartBars.map((b) => Math.abs(b.quantity)));

  return (
    <BottomSheet
      open={visible}
      onClose={onClose}
      title={item?.name ?? 'Item Supplies'}
      subtitle={`Current Stock: ${item?.quantity ?? 0} ${item?.unit_abbr ?? ''} · ${item?.stock_mode ?? 'standard'}`}
      snapPoints={['65%', '90%']}
    >
      <ChipRow>
        {monthChoices.map((m) => (
          <Chip key={m} label={m} selected={m === monthYm} onPress={() => onSelectMonth(m)} />
        ))}
      </ChipRow>

      <View style={styles.tilesRow}>
        <StatTile label="Supplied" value={`+${totalIn}`} tone="success" />
        <StatTile label="Corrections" value={`${totalCorrections}`} tone="warning" />
        <StatTile label="Net Inbound" value={`${netInbound} ${item?.unit_abbr ?? ''}`} />
      </View>

      {chartBars.length > 0 ? (
        <Card padding={12}>
          <Text variant="caption" tone="secondary">
            MOVEMENT MINI CHART ({monthYm})
          </Text>
          <View style={styles.miniChart}>
            {chartBars.map((bar) => {
              const hPct = Math.max(16, Math.round((Math.abs(bar.quantity) / maxAbsQty) * 44));
              const barColor =
                bar.quantity < 0
                  ? theme.tokens.colors.danger.solid
                  : bar.direction === 'inbound'
                    ? theme.tokens.colors.accent.solid
                    : theme.tokens.colors.textMuted;
              return (
                <View key={bar.id} style={styles.barCol}>
                  <View
                    style={{
                      width: 10,
                      height: hPct,
                      borderRadius: 3,
                      backgroundColor: barColor,
                    }}
                  />
                  <Text variant="caption" tone="muted" tabular style={{ fontSize: 9 }}>
                    {bar.business_date.slice(8)}
                  </Text>
                </View>
              );
            })}
          </View>
        </Card>
      ) : null}

      {query.isLoading ? (
        <View style={{ gap: 8 }}>
          <Skeleton height={44} />
          <Skeleton height={44} />
        </View>
      ) : rows.length === 0 ? (
        <EmptyState
          title={`No supplies in ${monthYm}`}
          message={`No ledger supply entries recorded for ${item?.name ?? 'this item'}.`}
        />
      ) : (
        <Card padding={12}>
          {rows.map((r, idx) => (
            <ListRow
              key={r.id}
              title={`${r.from_canteen_name} → ${r.to_canteen_name}`}
              subtitle={`${formatDisplayDate(r.business_date)} · Rate ${formatInrMoney(r.unit_price)}`}
              badge={
                <Badge
                  label={
                    r.is_reversal
                      ? `Corr ${r.quantity}`
                      : `${r.quantity > 0 ? `+${r.quantity}` : r.quantity}`
                  }
                  tone={
                    r.is_reversal ? 'warning' : r.direction === 'inbound' ? 'success' : 'neutral'
                  }
                />
              }
              divider={idx < rows.length - 1}
            />
          ))}
        </Card>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  tilesRow: { flexDirection: 'row', gap: 8 },
  miniChart: {
    height: 62,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    paddingTop: 6,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
  },
});
