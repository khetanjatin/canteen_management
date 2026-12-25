import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Fingerprint, ScanFace, ShieldCheck } from 'lucide-react-native';
import { APP_NAME, LoginWithUsernameSchema } from '@gla-canteen/shared';
import { Badge, Button, Card, Input, Screen, Text } from '@/components/ui';
import { useBiometrics } from '@/features/biometrics';
import { getMobileConfig } from '@/lib/config';
import { useAppTheme } from '@/lib/theme';
import { useAuth } from '@/providers/auth-provider';
import { useVersionGate } from '@/providers/version-gate-provider';

export default function LoginScreen() {
  const theme = useAppTheme();
  const { signInWithUsername, lastAuthError } = useAuth();
  const { gate } = useVersionGate();
  const biometrics = useBiometrics();
  const config = getMobileConfig();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const visibleError = errorMsg ?? lastAuthError;

  async function handleLogin() {
    setErrorMsg(null);
    const parsed = LoginWithUsernameSchema.safeParse({ username, password });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Enter your username and password.');
      return;
    }

    setSubmitting(true);
    try {
      await signInWithUsername(parsed.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen safeBottom contentStyle={styles.container}>
      <View style={styles.brandRow}>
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
          <ShieldCheck size={22} color={theme.tokens.colors.accent.solid} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="heading">{APP_NAME}</Text>
          <Text variant="small" tone="secondary">
            Sign in with your assigned canteen username.
          </Text>
        </View>
      </View>

      {gate.updateAvailable ? (
        <Card>
          <Badge label="UPDATE AVAILABLE" tone="warning" />
          <Text variant="small" tone="secondary">
            Version v{gate.currentVersion} is available (currently v{gate.installedVersion}).
          </Text>
        </Card>
      ) : null}

      <Card style={{ gap: 14 }}>
        {visibleError ? (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: theme.tokens.colors.danger.soft,
                borderColor: '#FECACA',
                borderRadius: theme.tokens.radii.md,
              },
            ]}
          >
            <Text variant="small" tone="danger">
              {visibleError}
            </Text>
          </View>
        ) : null}

        <Input
          label="Username"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="username"
          placeholder="e.g. block_a_mgr"
        />

        <Input
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          textContentType="password"
          placeholder="Enter password"
          onSubmitEditing={() => void handleLogin()}
        />

        <Button
          title="Sign In"
          size="primary"
          onPress={() => void handleLogin()}
          loading={submitting}
        />

        {biometrics.canQuickUnlockOnLogin ? (
          <Button
            title={`Unlock with ${biometrics.capability.label}`}
            variant="secondary"
            size="compact"
            disabled={submitting || biometrics.unlocking}
            icon={
              biometrics.capability.label === 'Face ID' ? (
                <ScanFace size={16} color={theme.tokens.colors.accent.solid} />
              ) : biometrics.capability.label === 'Fingerprint' ? (
                <Fingerprint size={16} color={theme.tokens.colors.accent.solid} />
              ) : (
                <ShieldCheck size={16} color={theme.tokens.colors.accent.solid} />
              )
            }
            onPress={() => biometrics.requestColdStartUnlock()}
          />
        ) : null}
      </Card>

      <Text variant="caption" tone="muted" align="center">
        v{config.appVersion} · Secured with Expo SecureStore
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: 16,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logoBox: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBanner: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
