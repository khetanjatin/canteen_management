import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Canteen, UserRole } from '@gla-canteen/shared';
import { BottomSheet, Button, Card, Input, Text, useToast } from '@/components/ui';
import { useLockCanteenMutation, useUnlockCanteenMutation } from '@/hooks/use-admin-queries';
import { canUnlockCanteen } from '@/lib/admin-helpers';
import { hapticError, hapticSuccess } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';

export function LockUnlockModal({
  visible,
  canteen,
  role,
  onClose,
}: {
  visible: boolean;
  canteen: Canteen | null;
  role: UserRole | null | undefined;
  onClose: () => void;
}) {
  const theme = useAppTheme();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const lockMutation = useLockCanteenMutation();
  const unlockMutation = useUnlockCanteenMutation();

  if (!canteen) return null;

  const isLocked = canteen.is_locked;
  const allowUnlock = canUnlockCanteen(role);
  const busy = lockMutation.isPending || unlockMutation.isPending;

  async function handleConfirm() {
    if (!canteen) return;
    setErrorMsg(null);
    try {
      if (isLocked) {
        await unlockMutation.mutateAsync({ p_id: canteen.id });
        toast.success(`${canteen.name} unlocked.`);
      } else {
        await lockMutation.mutateAsync({
          p_id: canteen.id,
          p_reason: reason.trim() || null,
        });
        toast.success(`${canteen.name} locked.`);
      }
      hapticSuccess();
      onClose();
    } catch (err) {
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Canteen lock operation failed.');
    }
  }

  return (
    <BottomSheet
      open={visible}
      onClose={onClose}
      title={isLocked ? `Unlock ${canteen.name}` : `Lock ${canteen.name}`}
      subtitle={isLocked ? 'Super Admin override' : 'Blocks manager writes'}
      snapPoints={['58%', '85%']}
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
            title={isLocked ? 'Confirm Unlock' : 'Confirm Lock'}
            variant={isLocked ? 'primary' : 'danger'}
            size="compact"
            loading={busy}
            disabled={isLocked && !allowUnlock}
            style={{ flex: 1 }}
            onPress={() => void handleConfirm()}
          />
        </View>
      }
    >
      <View style={styles.body}>
        <Card padding={12} style={{ backgroundColor: theme.colors.surface }}>
          <Text variant="small" tone="secondary">
            {isLocked
              ? 'Unlocking re-enables stock updates, supplies, and manager writes until tonight’s verification or scheduled auto-unlock.'
              : 'Locking prevents manager writes on this canteen until a Super Admin unlocks it or scheduled auto-unlock runs.'}
          </Text>
          {isLocked && canteen.lock_reason && (
            <Text variant="small" tone="warning" style={{ fontWeight: '600', marginTop: 4 }}>
              Reason: {canteen.lock_reason}
            </Text>
          )}
        </Card>

        {isLocked && !allowUnlock && (
          <Card
            padding={12}
            style={{ backgroundColor: theme.colors.warningBg, borderColor: '#FDE68A' }}
          >
            <Text variant="small" style={{ color: theme.colors.warning, fontWeight: '600' }}>
              Only Super Admin can unlock a locked canteen.
            </Text>
          </Card>
        )}

        {!isLocked && (
          <Input
            label="Lock Reason (optional)"
            placeholder="e.g. Manual audit / end-of-day reconciliation"
            value={reason}
            onChangeText={setReason}
          />
        )}

        {errorMsg && (
          <Text variant="small" tone="danger">
            {errorMsg}
          </Text>
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  footer: { flexDirection: 'row', gap: 10 },
});
