import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import { getHomeHrefForRole } from '@/lib/routing';
import { useAppTheme } from '@/lib/theme';
import { useAuth } from '@/providers/auth-provider';

export default function IndexRedirectScreen() {
  const { status, profile } = useAuth();
  const theme = useAppTheme();

  if (status === 'loading') {
    return (
      <View style={[styles.root, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  if (status === 'unauthenticated' || !profile) {
    return <Redirect href="/(auth)/login" />;
  }

  return <Redirect href={getHomeHrefForRole(profile.role)} />;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
