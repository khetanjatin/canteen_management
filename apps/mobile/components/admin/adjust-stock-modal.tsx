import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Canteen } from '@gla-canteen/shared';
import { Badge, BottomSheet, Button, Card, Input, Stepper, Text, useToast } from '@/components/ui';
import { useAdjustStockMutation } from '@/hooks/use-admin-queries';
import { hapticError, hapticSuccess } from '@/lib/haptics';
import type { ManagerStockRow } from '@/lib/manager-helpers';
import { useAppTheme } from '@/lib/theme';

export function AdjustStockModal({
  visible,
  canteen,
  item,
  onClose,
}: {
  visible: boolean;
  canteen: Canteen | null;
  item: ManagerStockRow | null;
  onClose: () => void;
}) {
  const theme = useAppTheme();
  const toast = useToast();
  const [newQty, setNewQty] = useState(() => (item ? item.quantity : 0));
  const [description, setDescription] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const adjustMutation = useAdjustStockMutation(canteen?.id ?? '');

  if (!canteen || !item) return null;

  const delta = newQty - item.quantity;
  const deltaText = `${delta >= 0 ? '+' : ''}${Number(delta.toFixed(3))} ${item.unit_abbr}`;

  async function handleSave() {
    if (!canteen || !item) return;
    setErrorMsg(null);
    if (!Number.isFinite(newQty) || newQty < 0) {
      setErrorMsg('Enter a valid non-negative stock quantity.');
      hapticError();
      return;
    }
    if (!description.trim()) {
      setErrorMsg('Adjustment reason is required.');
      hapticError();
      return;
    }
    try {
      await adjustMutation.mutateAsync({
        p_canteen_id: canteen.id,
        p_item_id: item.id,
        p_new_quantity: newQty,
        p_description: description.trim(),
      });
      hapticSuccess();
      toast.success(`Adjusted ${item.name} (${deltaText}).`);
      onClose();
    } catch (err) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Stock adjustment rejected.');
    }
  }

  return (
    <BottomSheet
      open={visible}
      onClose={onClose}
      title={`Adjust ${item.name}`}
      subtitle={`${canteen.name} • ${item.stock_mode === 'meter' ? 'Meter item' : 'Standard stock'}`}
      snapPoints={['65%', '90%']}
      footer={
        <View style={styles.footer}>
          <Button
            title="Cancel"
            variant="secondary"
            size="compact"
            style={{ flex: 1 }}
            onPress={onClose}
          />
          <Button
            title="Save Adjustment"
            variant="primary"
            size="compact"
            loading={adjustMutation.isPending}
            style={{ flex: 1 }}
            onPress={() => void handleSave()}
          />
        </View>
      }
    >
      <View style={styles.body}>
        <Card padding={12} style={[styles.summaryBox, { backgroundColor: theme.colors.surface }]}>
          <View style={styles.rowBetween}>
            <Text variant="small" tone="secondary">
              Current Stock: {item.quantity} {item.unit_abbr}
            </Text>
            <Badge
              label={`Delta ${deltaText}`}
              tone={delta > 0 ? 'success' : delta < 0 ? 'danger' : 'neutral'}
            />
          </View>
          <View style={styles.stepperRow}>
            <Text variant="bodyStrong">New Balance ({item.unit_abbr})</Text>
            <Stepper value={newQty} min={0} step={1} onChange={setNewQty} />
          </View>
        </Card>

        <Input
          label="Adjustment Reason (required)"
          placeholder="e.g. Physical count / spoilage / meter reset"
          value={description}
          onChangeText={setDescription}
          error={errorMsg ?? undefined}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  summaryBox: { gap: 10 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footer: { flexDirection: 'row', gap: 10 },
});
