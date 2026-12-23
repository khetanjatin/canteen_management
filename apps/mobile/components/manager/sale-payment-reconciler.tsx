import { StyleSheet, View } from 'react-native';
import { CheckCircle2 } from 'lucide-react-native';
import { Badge, Button, Card, Input, Text } from '@/components/ui';
import { formatInrMoney, useAppTheme } from '@/lib/theme';

export function SalePaymentReconciler({
  itemsSubtotal,
  prevAdjustment,
  prevReason,
  saleTotal,
  paidTotal,
  remainingDiff,
  isSplitValid,
  tolerance,
  cashText,
  onlineText,
  otherText,
  onChangeCash,
  onChangeOnline,
  onChangeOther,
}: {
  itemsSubtotal: number;
  prevAdjustment: number;
  prevReason: string | null;
  saleTotal: number;
  paidTotal: number;
  remainingDiff: number;
  isSplitValid: boolean;
  tolerance: number;
  cashText: string;
  onlineText: string;
  otherText: string;
  onChangeCash: (val: string) => void;
  onChangeOnline: (val: string) => void;
  onChangeOther: (val: string) => void;
}) {
  const theme = useAppTheme();

  function fillRemainderTo(target: 'cash' | 'online') {
    const c = Number(cashText || '0');
    const o = Number(onlineText || '0');
    const oth = Number(otherText || '0');
    if (target === 'cash') {
      const next = Math.max(0, saleTotal - o - oth);
      onChangeCash(next.toFixed(2));
    } else {
      const next = Math.max(0, saleTotal - c - oth);
      onChangeOnline(next.toFixed(2));
    }
  }

  return (
    <Card>
      <View style={styles.rowBetween}>
        <Text variant="title">Payment Reconciliation</Text>
        <View style={styles.statusRow}>
          {isSplitValid ? (
            <CheckCircle2 size={15} color={theme.tokens.colors.success.text} />
          ) : null}
          <Badge
            label={isSplitValid ? 'Balanced' : `Diff ${formatInrMoney(remainingDiff)}`}
            tone={isSplitValid ? 'success' : 'danger'}
          />
        </View>
      </View>

      <View
        style={[
          styles.calcBox,
          {
            backgroundColor: theme.tokens.colors.surface,
            borderColor: theme.tokens.colors.border,
            borderRadius: theme.tokens.radii.md,
          },
        ]}
      >
        <View style={styles.calcLineRow}>
          <Text variant="small" tone="secondary">
            Items Subtotal
          </Text>
          <Text variant="small" tabular>
            {formatInrMoney(itemsSubtotal)}
          </Text>
        </View>
        <View style={styles.calcLineRow}>
          <Text variant="small" tone="secondary">
            Prev-Day Adj{prevReason ? ` (${prevReason})` : ''}
          </Text>
          <Text variant="small" tabular>
            {prevAdjustment >= 0 ? '+' : ''}
            {formatInrMoney(prevAdjustment)}
          </Text>
        </View>
        <View
          style={[
            styles.calcLineRow,
            styles.totalDivider,
            { borderTopColor: theme.tokens.colors.border },
          ]}
        >
          <Text variant="bodyStrong">Net Sale Total (±₹{tolerance})</Text>
          <Text variant="bodyStrong" tabular tone="accent">
            {formatInrMoney(saleTotal)}
          </Text>
        </View>
        <View style={styles.calcLineRow}>
          <Text variant="caption" tone="secondary">
            Entered Split
          </Text>
          <Text variant="caption" tabular tone={isSplitValid ? 'success' : 'danger'}>
            {formatInrMoney(paidTotal)}
          </Text>
        </View>
      </View>

      <View style={styles.inputRow}>
        <Input
          containerStyle={{ flex: 1 }}
          label="Cash (₹)"
          value={cashText}
          onChangeText={onChangeCash}
          keyboardType="decimal-pad"
        />
        <Input
          containerStyle={{ flex: 1 }}
          label="Online (₹)"
          value={onlineText}
          onChangeText={onChangeOnline}
          keyboardType="decimal-pad"
        />
        <Input
          containerStyle={{ flex: 1 }}
          label="Other (₹)"
          value={otherText}
          onChangeText={onChangeOther}
          keyboardType="decimal-pad"
        />
      </View>

      <View style={styles.quickRow}>
        <Button
          title="Fill Rest → Cash"
          variant="secondary"
          onPress={() => fillRemainderTo('cash')}
          style={{ flex: 1 }}
        />
        <Button
          title="Fill Rest → Online"
          variant="secondary"
          onPress={() => fillRemainderTo('online')}
          style={{ flex: 1 }}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  calcBox: { borderWidth: 1, padding: 10, gap: 4 },
  calcLineRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  totalDivider: { borderTopWidth: 1, paddingTop: 6, marginTop: 2 },
  inputRow: { flexDirection: 'row', gap: 8 },
  quickRow: { flexDirection: 'row', gap: 8 },
});
