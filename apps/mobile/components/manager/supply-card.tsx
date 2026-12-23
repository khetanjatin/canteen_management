import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronDown, ChevronUp, User } from 'lucide-react-native';
import { Badge, Card, ListRow, Text } from '@/components/ui';
import { hapticLight } from '@/lib/haptics';
import type { ManagerSupplyView } from '@/lib/manager-helpers';
import { formatDisplayDate, formatInrMoney, useAppTheme } from '@/lib/theme';

function formatActorTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SupplyCard({ supply, isToday }: { supply: ManagerSupplyView; isToday: boolean }) {
  const theme = useAppTheme();
  const [expanded, setExpanded] = useState(isToday);

  return (
    <Card padding={14}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => {
          hapticLight();
          setExpanded((prev) => !prev);
        }}
        style={styles.header}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {supply.from_canteen_name} &rarr; {supply.to_canteen_name}
          </Text>
          <Text variant="caption" tone="secondary" tabular>
            {isToday
              ? `Today · ${formatDisplayDate(supply.business_date)}`
              : formatDisplayDate(supply.business_date)}{' '}
            · {supply.lines.length} item{supply.lines.length === 1 ? '' : 's'} · Net Qty{' '}
            {supply.net_quantity} · {formatInrMoney(supply.total_amount)}
          </Text>
          <View style={styles.actorRow}>
            <User size={12} color={theme.tokens.colors.accent.solid} />
            <Text variant="caption" tone="accent" numberOfLines={1} style={{ flexShrink: 1 }}>
              Batch by {supply.created_by_label}
              {supply.created_at ? ` · ${formatActorTime(supply.created_at)}` : ''}
            </Text>
          </View>
        </View>
        <View style={styles.badges}>
          <Badge
            label={supply.direction === 'inbound' ? 'Inbound' : 'Outbound'}
            tone={supply.direction === 'inbound' ? 'success' : 'neutral'}
          />
          {expanded ? (
            <ChevronUp size={16} color={theme.tokens.colors.textSecondary} />
          ) : (
            <ChevronDown size={16} color={theme.tokens.colors.textSecondary} />
          )}
        </View>
      </Pressable>

      {expanded ? (
        <View style={[styles.lines, { borderTopColor: theme.tokens.colors.border }]}>
          {supply.lines.map((line, idx) => {
            const isCompensating = Boolean(line.reversed_item_id) || line.quantity < 0;

            return (
              <View
                key={line.id}
                style={[
                  styles.lineItem,
                  idx < supply.lines.length - 1
                    ? { borderBottomWidth: 1, borderBottomColor: theme.tokens.colors.border }
                    : undefined,
                ]}
              >
                <View style={{ flex: 1 }}>
                  <ListRow
                    title={line.item_name}
                    subtitle={`Qty ${line.quantity > 0 ? `+${line.quantity}` : line.quantity} ${line.unit_abbr} × ${formatInrMoney(line.unit_price)}`}
                    badge={
                      isCompensating ? (
                        <Badge label="Negative Correction" tone="warning" />
                      ) : line.is_reversed_original ? (
                        <Badge label="Reversed" tone="neutral" />
                      ) : undefined
                    }
                  />
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  actorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 1,
  },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  lines: { borderTopWidth: 1, marginTop: 8, paddingTop: 4 },
  lineItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
