import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { CalendarCheck, FileText, KeyRound, LogOut, Palette } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BackHeader } from '@/components/layout/mobile-headers';
import {
  Avatar,
  Badge,
  BottomSheet,
  Button,
  Card,
  ConfirmSheet,
  Input,
  ListRow,
  Screen,
  SectionHeader,
  Text,
  useToast,
} from '@/components/ui';
import { useCanteenByIdQuery, useChangePasswordMutation } from '@/hooks/use-canteen-queries';
import { hapticError, hapticSuccess } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';
import { useAuth } from '@/providers/auth-provider';

export function AccountView() {
  const theme = useAppTheme();
  const router = useRouter();
  const toast = useToast();
  const { profile, signOut } = useAuth();
  const canteenQuery = useCanteenByIdQuery(profile?.canteen_id);
  const changePasswordMutation = useChangePasswordMutation();

  const [passwordSheetOpen, setPasswordSheetOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const displayName = profile?.name || profile?.username || 'Canteen User';
  const roleLabel =
    profile?.role === 'super_admin'
      ? 'Super Admin'
      : profile?.role === 'admin'
        ? 'Admin'
        : 'Manager';
  const appVersion = Constants.expoConfig?.version ?? '2.0.0';

  async function handlePasswordSave() {
    setPasswordError(null);
    if (!currentPassword) {
      setPasswordError('Current password is required.');
      hapticError();
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters.');
      hapticError();
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError('New password must differ from current password.');
      hapticError();
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      hapticError();
      return;
    }

    setUpdatingPassword(true);
    try {
      await changePasswordMutation.mutateAsync({
        current_password: currentPassword,
        new_password: newPassword,
      });
      hapticSuccess();
      toast.success('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSheetOpen(false);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Unable to update password.');
      hapticError();
    } finally {
      setUpdatingPassword(false);
    }
  }

  async function handleConfirmSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      hapticSuccess();
    } finally {
      setSigningOut(false);
      setSignOutConfirmOpen(false);
    }
  }

  return (
    <Screen header={<BackHeader title="Account" subtitle="Profile & preferences" />}>
      <Card padding={16}>
        <View style={styles.profileRow}>
          <Avatar name={displayName} size={48} />
          <View style={styles.profileMeta}>
            <Text variant="title" numberOfLines={1}>
              {displayName}
            </Text>
            <Text variant="small" tone="secondary">
              @{profile?.username ?? '—'}
              {canteenQuery.data?.name ? ` • ${canteenQuery.data.name}` : ''}
            </Text>
          </View>
          <Badge label={roleLabel} tone="accent" />
        </View>
      </Card>

      <SectionHeader title="Self Service" />
      <Card padding={0} style={styles.groupedCard}>
        <ListRow
          padded
          title="My Attendance"
          subtitle="Monthly punches, overtime & leave balance"
          left={<CalendarCheck size={18} color={theme.tokens.colors.accent.solid} />}
          chevron
          divider
          onPress={() => router.push('/my-attendance')}
        />
        <ListRow
          padded
          title="My Payslips"
          subtitle="Salary statements & statutory breakdown"
          left={<FileText size={18} color={theme.tokens.colors.accent.solid} />}
          chevron
          onPress={() => router.push('/my-payslips')}
        />
      </Card>

      <SectionHeader title="Security & App" />
      <Card padding={0} style={styles.groupedCard}>
        <ListRow
          padded
          title="Change Password"
          subtitle="Update your sign-in password"
          left={<KeyRound size={18} color={theme.colors.textSecondary} />}
          chevron
          divider
          onPress={() => {
            setPasswordError(null);
            setNewPassword('');
            setConfirmPassword('');
            setPasswordSheetOpen(true);
          }}
        />
        <ListRow
          padded
          title="Design System Preview"
          subtitle="Shared UI primitives & tokens"
          left={<Palette size={18} color={theme.colors.textSecondary} />}
          chevron
          divider
          onPress={() => router.push('/design-preview')}
        />
        <ListRow
          padded
          title="App Version"
          rightValue={`v${appVersion}`}
          accessibilityLabel={`App version ${appVersion}`}
        />
      </Card>

      <View style={styles.signOutWrap}>
        <Button
          title="Sign Out"
          variant="danger"
          size="primary"
          icon={<LogOut size={16} color="#FFFFFF" />}
          onPress={() => setSignOutConfirmOpen(true)}
        />
      </View>

      <BottomSheet
        open={passwordSheetOpen}
        onClose={() => setPasswordSheetOpen(false)}
        title="Change Password"
        subtitle="Minimum 8 characters"
        snapPoints={['65%', '90%']}
        footer={
          <View style={styles.sheetFooter}>
            <Button
              title="Cancel"
              variant="secondary"
              size="compact"
              style={{ flex: 1 }}
              onPress={() => setPasswordSheetOpen(false)}
            />
            <Button
              title="Update Password"
              variant="primary"
              size="compact"
              loading={updatingPassword}
              style={{ flex: 1 }}
              onPress={() => void handlePasswordSave()}
            />
          </View>
        }
      >
        <View style={styles.sheetBody}>
          <Input
            label="Current Password"
            secureTextEntry
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholder="Enter current password"
          />
          <Input
            label="New Password"
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="Enter new password"
          />
          <Input
            label="Confirm Password"
            secureTextEntry
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Re-enter new password"
            error={passwordError ?? undefined}
          />
        </View>
      </BottomSheet>

      <ConfirmSheet
        open={signOutConfirmOpen}
        onClose={() => setSignOutConfirmOpen(false)}
        title="Sign Out"
        message="You will need your username and password to sign back in on this device."
        confirmLabel="Sign Out"
        confirmVariant="danger"
        loading={signingOut}
        onConfirm={() => void handleConfirmSignOut()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  profileMeta: {
    flex: 1,
    gap: 2,
  },
  groupedCard: {
    overflow: 'hidden',
  },
  signOutWrap: {
    marginTop: 8,
  },
  sheetBody: {
    gap: 12,
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: 10,
  },
});
