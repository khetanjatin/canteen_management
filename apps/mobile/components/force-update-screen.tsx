import { StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Screen, Text } from '@/components/ui';
import { useAppTheme } from '@/lib/theme';
import type { VersionGateState } from '@/lib/version-gate';

export function ForceUpdateScreen({
  gate,
  checking,
  onRetry,
}: {
  gate: VersionGateState;
  checking: boolean;
  onRetry: () => void;
}) {
  const theme = useAppTheme();

  return (
    <Screen scroll={false} contentStyle={styles.center}>
      <Card style={styles.card}>
        <Badge label="UPDATE REQUIRED" tone="danger" />
        <Text variant="heading">Please update GLA Canteen</Text>
        <Text variant="body" tone="secondary">
          Your installed mobile version ({gate.installedVersion}) is older than the minimum
          supported version ({gate.minVersion ?? '—'}) configured by your administrator.
        </Text>

        <View
          style={[
            styles.metaBox,
            {
              backgroundColor: theme.tokens.colors.surface,
              borderColor: theme.tokens.colors.border,
              borderRadius: theme.tokens.radii.md,
            },
          ]}
        >
          <Text variant="small" tabular>
            Installed: v{gate.installedVersion}
          </Text>
          <Text variant="small" tabular>
            Minimum Required: v{gate.minVersion ?? '—'}
          </Text>
          {gate.currentVersion ? (
            <Text variant="small" tone="secondary" tabular>
              Latest Available: v{gate.currentVersion}
            </Text>
          ) : null}
        </View>

        <Button title="Recheck App Version" size="primary" onPress={onRetry} loading={checking} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 400,
    gap: 12,
  },
  metaBox: {
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
});
