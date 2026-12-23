import { StyleSheet } from 'react-native';
import { Badge, Button, Card, Screen, Text } from '@/components/ui';
import { useAuth } from '@/providers/auth-provider';

export default function UnauthorizedScreen() {
  const { signOut } = useAuth();

  return (
    <Screen safeBottom padded scroll={false} contentStyle={styles.center}>
      <Card style={styles.card}>
        <Badge label="UNAUTHORIZED" tone="danger" />
        <Text variant="heading">Access Unavailable</Text>
        <Text variant="body" tone="secondary">
          Your account role is not permitted to access this screen.
        </Text>
        <Button title="Sign Out" variant="danger" size="primary" onPress={() => void signOut()} />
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
});
