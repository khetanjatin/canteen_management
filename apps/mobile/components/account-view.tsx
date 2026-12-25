import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import {
  CalendarCheck,
  FileText,
  Fingerprint,
  Info,
  KeyRound,
  LogOut,
  Palette,
  ScanFace,
  ShieldCheck,
} from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { BackHeader } from '@/components/layout/mobile-headers';
import { Avatar, Badge, Button, Card, ListRow, Screen, SectionHeader, Text } from '@/components/ui';
import { useBiometrics } from '@/features/biometrics';
import { useCanteenByIdQuery } from '@/hooks/use-canteen-queries';
import { hapticSuccess } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';
import { useAuth } from '@/providers/auth-provider';
import { ChangePasswordSheet } from './change-password-sheet';
import { SignOutSheet } from './sign-out-sheet';

function BiometricLeadingIcon({ label, color }: { label: string; color: string }) {
  if (label === 'Face ID') return <ScanFace size={18} color={color} />;
  if (label === 'Fingerprint') return <Fingerprint size={18} color={color} />;
  return <ShieldCheck size={18} color={color} />;
}

export function AccountView() {
  const theme = useAppTheme();
  const router = useRouter();
  const { profile, resetAuthGlobally } = useAuth();
  const biometrics = useBiometrics();
  const canteenQuery = useCanteenByIdQuery(profile?.canteen_id);

  const [passwordSheetOpen, setPasswordSheetOpen] = useState(false);
  const [signOutSheetOpen, setSignOutSheetOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const displayName = profile?.name || profile?.username || 'Canteen User';
  const roleLabel =
    profile?.role === 'super_admin'
      ? 'Super Admin'
      : profile?.role === 'admin'
        ? 'Admin'
        : 'Manager';
  const appVersion = Constants.expoConfig?.version ?? '2.0.0';

  const timeoutLabel =
    biometrics.policy.lockTimeoutMinutes <= 0
      ? 'Auto-lock: immediately when backgrounded'
      : `Auto-lock: after ${biometrics.policy.lockTimeoutMinutes} min in background`;

  const showBiometricToggle = biometrics.capability.available && biometrics.isAllowedForUser;
  const showSetupHint =
    biometrics.isAllowedForUser &&
    biometrics.capability.supported &&
    !biometrics.capability.enrolled;

  async function executeSignOut(keepBiometrics: boolean) {
    setSigningOut(true);
    try {
      await biometrics.signOutWithChoice(keepBiometrics);
      hapticSuccess();
    } finally {
      setSigningOut(false);
      setSignOutSheetOpen(false);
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
        {showBiometricToggle ? (
          <ListRow
            padded
            title={`${biometrics.capability.label} Login`}
            subtitle={timeoutLabel}
            left={
              <BiometricLeadingIcon
                label={biometrics.capability.label}
                color={theme.tokens.colors.accent.solid}
              />
            }
            divider
            badge={
              <Switch
                value={biometrics.isEnabledForCurrentUser}
                disabled={biometrics.toggling}
                onValueChange={(next) => {
                  void (next ? biometrics.enableFromAccount() : biometrics.disableFromAccount());
                }}
                accessibilityLabel={`Toggle ${biometrics.capability.label} login`}
              />
            }
          />
        ) : null}

        {showSetupHint ? (
          <ListRow
            padded
            title={`${biometrics.capability.label} Available`}
            subtitle="Set up biometrics in your device Settings to enable faster unlock."
            left={<Info size={18} color={theme.colors.textMuted} />}
            divider
          />
        ) : null}

        <ListRow
          padded
          title="Change Password"
          subtitle="Update your sign-in password"
          left={<KeyRound size={18} color={theme.colors.textSecondary} />}
          chevron
          divider
          onPress={() => setPasswordSheetOpen(true)}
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
          onPress={() => setSignOutSheetOpen(true)}
        />
      </View>

      <ChangePasswordSheet
        open={passwordSheetOpen}
        onClose={() => setPasswordSheetOpen(false)}
        onPasswordChanged={async () => {
          await biometrics.invalidateBiometricsOnPasswordChange();
          await resetAuthGlobally('Password changed. Please sign in with your new password.');
        }}
      />

      <SignOutSheet
        open={signOutSheetOpen}
        onClose={() => setSignOutSheetOpen(false)}
        biometricEnabled={biometrics.isEnabledForCurrentUser}
        biometricLabel={biometrics.capability.label}
        loading={signingOut}
        onSignOut={executeSignOut}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  profileMeta: { flex: 1, gap: 2 },
  groupedCard: { overflow: 'hidden' },
  signOutWrap: { marginTop: 8 },
});
