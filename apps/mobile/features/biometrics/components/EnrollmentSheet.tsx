import { StyleSheet, View } from 'react-native';
import { BottomSheet, Button, Text } from '@/components/ui';
import type { BiometricLabel } from '../types';

export function EnrollmentSheet({
  open,
  label,
  loading,
  onEnable,
  onNotNow,
  onDontAskAgain,
}: {
  open: boolean;
  label: BiometricLabel;
  loading: boolean;
  onEnable: () => void;
  onNotNow: () => void;
  onDontAskAgain: () => void;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={onNotNow}
      title={`Enable ${label} for faster sign-in?`}
      subtitle={`Use ${label} instead of re-typing your password every time you open the app.`}
      snapPoints={['44%']}
    >
      <View style={styles.body}>
        <Text variant="small" tone="secondary">
          Only a hardware-protected session token is stored on this device. Your username and
          password are never saved.
        </Text>
        <View style={styles.actions}>
          <Button
            title={`Enable ${label}`}
            variant="primary"
            size="primary"
            loading={loading}
            onPress={onEnable}
          />
          <View style={styles.secondaryRow}>
            <Button
              title="Not now"
              variant="secondary"
              size="compact"
              disabled={loading}
              style={styles.flexBtn}
              onPress={onNotNow}
            />
            <Button
              title="Don't ask again"
              variant="ghost"
              size="compact"
              disabled={loading}
              style={styles.flexBtn}
              onPress={onDontAskAgain}
            />
          </View>
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 16,
  },
  actions: {
    gap: 10,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  flexBtn: {
    flex: 1,
  },
});
