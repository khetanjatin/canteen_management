import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SaleWithItems } from '@gla-canteen/shared';
import { BottomSheet, Button, Card, Input, Text, useToast } from '@/components/ui';
import { useUpdateVerificationMutation, useVerifySaleMutation } from '@/hooks/use-admin-queries';
import { hapticError, hapticSuccess } from '@/lib/haptics';
import { formatDisplayDate, formatInrMoney, useAppTheme } from '@/lib/theme';

export function VerifySaleModal({
  visible,
  mode,
  canteenId,
  sale,
  onClose,
}: {
  visible: boolean;
  mode: 'verify' | 'reverify';
  canteenId: string;
  sale: SaleWithItems | null;
  onClose: () => void;
}) {
  const theme = useAppTheme();
  const toast = useToast();
  const [adjustmentText, setAdjustmentText] = useState(() =>
    sale ? String(sale.next_day_adjustment ?? 0) : '0',
  );
  const [reason, setReason] = useState(() => sale?.next_day_reason ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const verifyMutation = useVerifySaleMutation(canteenId);
  const updateMutation = useUpdateVerificationMutation(canteenId);

  if (!sale) return null;

  const busy = verifyMutation.isPending || updateMutation.isPending;

  async function handleSubmit() {
    if (!sale) return;
    setErrorMsg(null);
    const parsedAdj = adjustmentText.trim() === '' ? 0 : Number(adjustmentText);
    if (!Number.isFinite(parsedAdj)) {
      setErrorMsg('Next-day adjustment must be a valid number.');
      hapticError();
      return;
    }

    try {
      const payload = {
        p_sale_id: sale.id,
        p_adjustment: parsedAdj,
        p_reason: reason.trim() || null,
      };
      if (mode === 'reverify') {
        await updateMutation.mutateAsync(payload);
        toast.success('Verification updated.');
      } else {
        await verifyMutation.mutateAsync(payload);
        toast.success('Sale verified and canteen locked.');
      }
      hapticSuccess();
      onClose();
    } catch (err) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed.');
    }
  }

  return (
    <BottomSheet
      open={visible}
      onClose={onClose}
      title={mode === 'reverify' ? "Re-verify Today's Sale" : 'Verify Sale & Lock Canteen'}
      subtitle={`${formatDisplayDate(sale.business_date)} • ${formatInrMoney(sale.total_amount)}`}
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
            title={mode === 'reverify' ? 'Update Verification' : 'Verify & Lock'}
            variant="primary"
            size="compact"
            loading={busy}
            style={{ flex: 1 }}
            onPress={() => void handleSubmit()}
          />
        </View>
      }
    >
      <View style={styles.body}>
        <Card padding={12} style={{ backgroundColor: theme.colors.surface }}>
          <Text variant="small" tone="secondary">
            {mode === 'reverify'
              ? 'Updating verification adjusts the carry-forward amount into tomorrow’s opening balance.'
              : 'Verifying records your sign-off, stores any next-day adjustment, and automatically locks this canteen.'}
          </Text>
        </Card>

        <Input
          label="Next-Day Adjustment (₹, optional)"
          keyboardType="numeric"
          placeholder="0 or -20 or 50"
          value={adjustmentText}
          onChangeText={setAdjustmentText}
        />

        <Input
          label="Adjustment Reason (optional)"
          placeholder="e.g. Cash short / loose change carry-forward"
          value={reason}
          onChangeText={setReason}
          error={errorMsg ?? undefined}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  footer: { flexDirection: 'row', gap: 10 },
});
