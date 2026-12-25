import { Fingerprint, ScanFace, ShieldCheck, WifiOff } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { APP_NAME } from '@gla-canteen/shared';
import { Button, Card, Screen, Text } from '@/components/ui';
import { useAppTheme } from '@/lib/theme';
import type { BiometricLabel } from '../types';

function BiometricGlyph({ label, color }: { label: BiometricLabel; color: string }) {
  if (label === 'Face ID') return <ScanFace size={24} color={color} />;
  if (label === 'Fingerprint') return <Fingerprint size={24} color={color} />;
  return <ShieldCheck size={24} color={color} />;
}

export function UnlockScreen({
  userName,
  label,
  unlocking,
  offlinePendingRetry,
  errorMessage,
  lockoutMessage,
  onUnlock,
  onRetryNetwork,
  onUsePassword,
  subtitle,
}: {
  userName: string;
  label: BiometricLabel;
  unlocking: boolean;
  offlinePendingRetry: boolean;
  errorMessage: string | null;
  lockoutMessage: string | null;
  onUnlock: () => void;
  onRetryNetwork: () => void;
  onUsePassword: () => void;
  subtitle?: string;
}) {
  const theme = useAppTheme();

  return (
    <Screen safeBottom contentStyle={styles.container}>
      <View style={styles.brandBlock}>
        <View
          style={[
            styles.logoBox,
            {
              backgroundColor: theme.tokens.colors.accent.soft,
              borderColor: '#CCFBF1',
              borderRadius: theme.tokens.radii.lg,
            },
          ]}
        >
          <BiometricGlyph label={label} color={theme.tokens.colors.accent.solid} />
        </View>
        <Text variant="heading" align="center">
          {APP_NAME}
        </Text>
        <Text variant="title" align="center">
          {userName}
        </Text>
        <Text variant="small" tone="secondary" align="center">
          {subtitle ?? `Unlock quickly with ${label} or switch to password sign-in.`}
        </Text>
      </View>

      <Card style={styles.card}>
        {offlinePendingRetry ? (
          <View
            style={[
              styles.noticeBox,
              {
                backgroundColor: theme.tokens.colors.warning.soft,
                borderColor: '#FDE68A',
                borderRadius: theme.tokens.radii.md,
              },
            ]}
          >
            <View style={styles.noticeRow}>
              <WifiOff size={16} color={theme.tokens.colors.warning.text} />
              <Text variant="bodyStrong" tone="warning">
                Offline — verification paused
              </Text>
            </View>
            <Text variant="small" tone="secondary">
              {label} succeeded locally. Reconnect to the internet and tap Retry to validate your
              session before loading canteen data.
            </Text>
            <Button
              title="Retry Connection"
              size="primary"
              loading={unlocking}
              onPress={onRetryNetwork}
            />
          </View>
        ) : null}

        {lockoutMessage || errorMessage ? (
          <View
            style={[
              styles.noticeBox,
              {
                backgroundColor: theme.tokens.colors.danger.soft,
                borderColor: '#FECACA',
                borderRadius: theme.tokens.radii.md,
              },
            ]}
          >
            <Text variant="small" tone="danger">
              {lockoutMessage ?? errorMessage}
            </Text>
          </View>
        ) : null}

        {!offlinePendingRetry ? (
          <Button
            title={`Unlock with ${label}`}
            size="primary"
            loading={unlocking}
            disabled={Boolean(lockoutMessage)}
            onPress={onUnlock}
            icon={<BiometricGlyph label={label} color="#FFFFFF" />}
          />
        ) : null}

        <Pressable
          onPress={onUsePassword}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Use password instead"
          style={styles.fallbackLink}
        >
          <Text variant="bodyStrong" tone="accent" align="center">
            Use password instead
          </Text>
        </Pressable>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: 20,
  },
  brandBlock: {
    alignItems: 'center',
    gap: 6,
  },
  logoBox: {
    width: 56,
    height: 56,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  card: {
    gap: 14,
  },
  noticeBox: {
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fallbackLink: {
    paddingVertical: 8,
  },
});
