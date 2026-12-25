import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Slot, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { AppErrorBoundary, ErrorFallbackCard } from '@/components/error-boundary';
import { ToastProvider } from '@/components/ui';
import { getMobileConfig } from '@/lib/config';
import { createMobileQueryClient } from '@/lib/query-client';
import { resolveMobileRedirect } from '@/lib/routing';
import { emitMobileUnauthorized } from '@/lib/api-client';
import { useAppTheme } from '@/lib/theme';
import { BiometricProvider } from '@/features/biometrics';
import { AuthProvider, useAuth } from '@/providers/auth-provider';
import { ServerTimeProvider } from '@/providers/server-time-provider';
import { VersionGateProvider } from '@/providers/version-gate-provider';

export { AppErrorBoundary as ErrorBoundary } from '@/components/error-boundary';

void SplashScreen.preventAutoHideAsync().catch(() => {
  // Keep startup resilient if splash screen is not available (e.g., web or test environment)
});

function AuthNavigationGate({ fontsReady }: { fontsReady: boolean }) {
  const { status, profile } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const theme = useAppTheme();

  useEffect(() => {
    if (fontsReady && status !== 'loading') {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsReady, status]);

  useEffect(() => {
    const target = resolveMobileRedirect({
      status,
      role: profile?.role ?? null,
      segments,
    });
    if (target) {
      router.replace(target);
    }
  }, [profile?.role, router, segments, status]);

  if (status === 'loading') {
    return (
      <View style={[styles.loaderRoot, { backgroundColor: theme.tokens.colors.background }]}>
        <ActivityIndicator size="large" color={theme.tokens.colors.accent.solid} />
      </View>
    );
  }

  return <Slot />;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  const fontsReady = fontsLoaded || Boolean(fontError);

  const [queryClient] = useState(() => createMobileQueryClient(() => emitMobileUnauthorized()));
  const [configError, setConfigError] = useState<Error | null>(() => {
    try {
      getMobileConfig();
      return null;
    } catch (err) {
      return err instanceof Error ? err : new Error('Invalid mobile environment configuration');
    }
  });

  useEffect(() => {
    if (fontsReady && configError) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [configError, fontsReady]);

  const sheetWrapper = (node: React.ReactNode) =>
    Platform.OS === 'web' ? node : <BottomSheetModalProvider>{node}</BottomSheetModalProvider>;

  if (configError) {
    return (
      <GestureHandlerRootView style={styles.flex}>
        <StatusBar style="dark" />
        <ErrorFallbackCard
          error={configError}
          onRetry={() => {
            try {
              getMobileConfig();
              setConfigError(null);
            } catch (err) {
              setConfigError(
                err instanceof Error ? err : new Error('Invalid mobile environment configuration'),
              );
            }
          }}
        />
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={styles.flex}>
      <AppErrorBoundary>
        <StatusBar style="dark" />
        <QueryClientProvider client={queryClient}>
          {sheetWrapper(
            <ToastProvider>
              <AuthProvider>
                <VersionGateProvider>
                  <BiometricProvider>
                    <ServerTimeProvider>
                      <AuthNavigationGate fontsReady={fontsReady} />
                    </ServerTimeProvider>
                  </BiometricProvider>
                </VersionGateProvider>
              </AuthProvider>
            </ToastProvider>,
          )}
        </QueryClientProvider>
      </AppErrorBoundary>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loaderRoot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
