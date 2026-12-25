import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ChangePasswordSchema } from '@gla-canteen/shared';
import { BottomSheet, Button, Input, Text, useToast } from '@/components/ui';
import { useChangePasswordMutation } from '@/hooks/use-canteen-queries';
import { hapticError, hapticSuccess } from '@/lib/haptics';

interface ChangePasswordSheetProps {
  open: boolean;
  onClose: () => void;
  onPasswordChanged: () => Promise<void>;
}

export function ChangePasswordSheet({
  open,
  onClose,
  onPasswordChanged,
}: ChangePasswordSheetProps) {
  const toast = useToast();
  const changePasswordMutation = useChangePasswordMutation();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const resetFields = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setFormError(null);
  };

  const handleClose = () => {
    resetFields();
    onClose();
  };

  const handleSubmit = async () => {
    setFormError(null);
    if (!currentPassword) {
      setFormError('Current password is required.');
      hapticError();
      return;
    }
    if (newPassword.length < 8) {
      setFormError('Password must be at least 8 characters.');
      hapticError();
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError('Passwords do not match.');
      hapticError();
      return;
    }

    const parsed = ChangePasswordSchema.safeParse({
      current_password: currentPassword,
      new_password: newPassword,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid password input.');
      hapticError();
      return;
    }

    try {
      await changePasswordMutation.mutateAsync(parsed.data);
      hapticSuccess();
      resetFields();
      onClose();
      toast.success('Password updated. Sign in with your new password.');
      await onPasswordChanged();
    } catch (err) {
      hapticError();
      setFormError(err instanceof Error ? err.message : 'Unable to update password.');
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={handleClose}
      title="Change Password"
      subtitle="Minimum 8 characters. Clears biometric unlock."
      snapPoints={['65%', '90%']}
      footer={
        <View style={styles.actions}>
          <Button
            title="Cancel"
            variant="secondary"
            size="compact"
            onPress={handleClose}
            disabled={changePasswordMutation.isPending}
            style={styles.flexBtn}
          />
          <Button
            title="Update Password"
            variant="primary"
            size="compact"
            loading={changePasswordMutation.isPending}
            onPress={() => void handleSubmit()}
            style={styles.flexBtn}
          />
        </View>
      }
    >
      <View style={styles.form}>
        <Input
          label="Current Password"
          value={currentPassword}
          onChangeText={setCurrentPassword}
          secureTextEntry
          autoCapitalize="none"
          placeholder="Enter current password"
        />
        <Input
          label="New Password"
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry
          autoCapitalize="none"
          placeholder="Enter new password"
        />
        <Input
          label="Confirm Password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry
          autoCapitalize="none"
          placeholder="Re-enter new password"
          error={formError ?? undefined}
        />
        {!formError ? (
          <Text variant="caption" tone="muted">
            Changing your password revokes existing sessions and clears stored biometric unlock.
          </Text>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  flexBtn: {
    flex: 1,
  },
});
