import { StyleSheet, View } from 'react-native';
import { BottomSheet, Button, ConfirmSheet } from '@/components/ui';

interface SignOutSheetProps {
  open: boolean;
  onClose: () => void;
  biometricEnabled: boolean;
  biometricLabel: string;
  loading: boolean;
  onSignOut: (keepBiometrics: boolean) => Promise<void>;
}

export function SignOutSheet({
  open,
  onClose,
  biometricEnabled,
  biometricLabel,
  loading,
  onSignOut,
}: SignOutSheetProps) {
  if (!biometricEnabled) {
    return (
      <ConfirmSheet
        open={open}
        onClose={onClose}
        title="Sign Out"
        message="You will need your username and password to sign back in on this device."
        confirmLabel="Sign Out"
        confirmVariant="danger"
        loading={loading}
        onConfirm={() => void onSignOut(false)}
      />
    );
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Keep biometric login for next time?"
      subtitle="Clearing it is the default. Keeping it retains only your hardware-protected refresh token."
      snapPoints={['44%']}
    >
      <View style={styles.choices}>
        <Button
          title={`Sign out & clear ${biometricLabel}`}
          variant="danger"
          size="primary"
          loading={loading}
          onPress={() => void onSignOut(false)}
        />
        <Button
          title={`Keep ${biometricLabel} & sign out`}
          variant="secondary"
          size="compact"
          disabled={loading}
          onPress={() => void onSignOut(true)}
        />
        <Button
          title="Cancel"
          variant="ghost"
          size="compact"
          disabled={loading}
          onPress={onClose}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  choices: {
    gap: 10,
    paddingBottom: 12,
  },
});
