import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Badge, Button, Card, EmptyState, ListRow, Text } from '@/components/ui';
import type { CatalogItemView, ManagerSaleView } from '@/lib/manager-helpers';
import { formatDisplayDate, formatInrMoney } from '@/lib/theme';

function formatVerifiedAt(iso: string | null | undefined): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SaleDayDetail({
  sale,
  selectedDate,
  isToday,
  canteenLocked,
  catalog,
  yesterdayNextAdjustment,
  yesterdayNextReason,
  onEditToday,
  allowEditWhenLocked = false,
  allowEditVerified = false,
  editButtonTitle,
  footerActions,
}: {
  sale: ManagerSaleView | null;
  selectedDate: string;
  isToday: boolean;
  canteenLocked: boolean;
  catalog: readonly CatalogItemView[];
  yesterdayNextAdjustment: number;
  yesterdayNextReason: string | null;
  onEditToday: () => void;
  allowEditWhenLocked?: boolean;
  allowEditVerified?: boolean;
  editButtonTitle?: string;
  footerActions?: ReactNode;
}) {
  const catMap = new Map(catalog.map((c) => [c.id, c]));
  const canCreateWhenEmpty = isToday && (allowEditWhenLocked || !canteenLocked);
  const dateLabel = isToday
    ? `Today · ${formatDisplayDate(selectedDate)}`
    : formatDisplayDate(selectedDate);

  if (!sale) {
    return (
      <View style={{ gap: 12 }}>
        {isToday && yesterdayNextAdjustment !== 0 ? (
          <Card padding={12}>
            <Text variant="small" tone="secondary">
              Carried Prev-Day Adjustment:{' '}
              <Text variant="bodyStrong" tabular>
                {yesterdayNextAdjustment >= 0 ? '+' : ''}
                {formatInrMoney(yesterdayNextAdjustment)}
              </Text>
              {yesterdayNextReason ? ` (${yesterdayNextReason})` : ''}
            </Text>
          </Card>
        ) : null}

        <EmptyState
          title={`No sale on ${dateLabel}`}
          message="No items or payment collections have been recorded for this business day."
          actionTitle={
            isToday
              ? canCreateWhenEmpty
                ? (editButtonTitle ?? "Create Today's Sale")
                : 'Canteen Locked'
              : undefined
          }
          onAction={isToday && canCreateWhenEmpty ? onEditToday : undefined}
        />
        {footerActions}
      </View>
    );
  }

  const isVerified = Boolean(sale.verified_by);
  const canEdit =
    isToday && (allowEditWhenLocked || !canteenLocked) && (allowEditVerified || !isVerified);

  return (
    <Card>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text variant="title">{dateLabel}</Text>
          <Text variant="small" tone="secondary" tabular>
            {sale.items.length} item(s) · Total {formatInrMoney(Number(sale.total_amount))}
          </Text>
          {sale.created_by_label ? (
            <Text variant="caption" tone="muted">
              Entered by {sale.created_by_label}
            </Text>
          ) : null}
          {isVerified ? (
            <Text variant="caption" tone="success">
              Verified by {sale.verified_by_label ?? 'Admin'}
              {sale.verified_at ? ` · ${formatVerifiedAt(sale.verified_at)}` : ''}
            </Text>
          ) : null}
        </View>
        <Badge
          label={isVerified ? 'Verified' : 'Pending'}
          tone={isVerified ? 'success' : 'warning'}
        />
      </View>

      <View style={styles.adjBox}>
        <Text variant="small" tone="secondary" tabular>
          Prev-Day Adj:{' '}
          <Text variant="bodyStrong" tabular>
            {Number(sale.previous_day_adjustment) >= 0 ? '+' : ''}
            {formatInrMoney(Number(sale.previous_day_adjustment))}
          </Text>
          {sale.previous_day_reason ? ` — ${sale.previous_day_reason}` : ''}
        </Text>
        {isVerified ? (
          <Text variant="small" tone="secondary" tabular>
            Verified Next-Day Adj:{' '}
            <Text variant="bodyStrong" tabular>
              {Number(sale.next_day_adjustment) >= 0 ? '+' : ''}
              {formatInrMoney(Number(sale.next_day_adjustment))}
            </Text>
            {sale.next_day_reason ? ` — ${sale.next_day_reason}` : ''}
          </Text>
        ) : null}
      </View>

      <View style={styles.splitRow}>
        <Badge label={`Cash ${formatInrMoney(Number(sale.cash_amount))}`} />
        <Badge label={`Online ${formatInrMoney(Number(sale.online_amount))}`} />
        <Badge label={`Other ${formatInrMoney(Number(sale.other_amount))}`} />
      </View>

      <View style={styles.lines}>
        {sale.items.map((line, idx) => {
          const meta = catMap.get(line.item_id);
          return (
            <ListRow
              key={line.id}
              title={meta?.name ?? line.item_id.slice(0, 8)}
              subtitle={`${line.quantity} ${meta?.unit_abbr ?? ''} × ${formatInrMoney(Number(line.unit_price))}`}
              badge={meta?.stock_mode === 'meter' ? <Badge label="Meter" tone="info" /> : undefined}
              rightValue={formatInrMoney(Number(line.total_price))}
              divider={idx < sale.items.length - 1}
            />
          );
        })}
      </View>

      {Boolean(sale.description) ? (
        <Text variant="small" tone="secondary">
          Note: {sale.description}
        </Text>
      ) : null}

      {isToday ? (
        <Button
          title={
            !allowEditWhenLocked && canteenLocked
              ? 'Canteen Locked'
              : !allowEditVerified && isVerified
                ? 'Verified (Read-Only)'
                : (editButtonTitle ?? "Edit Today's Sale")
          }
          disabled={!canEdit}
          variant={canEdit ? 'primary' : 'secondary'}
          size="primary"
          onPress={onEditToday}
        />
      ) : null}
      {footerActions}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  adjBox: { gap: 4, paddingVertical: 4 },
  splitRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  lines: { marginTop: 2 },
});
