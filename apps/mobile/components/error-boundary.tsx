import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { SafeAreaView, StyleSheet, View } from 'react-native';
import { Button, Card, Text } from '@/components/ui';
import { getAppTheme } from '@/lib/theme';

interface AppErrorBoundaryProps {
  children?: ReactNode;
  error?: Error;
  retry?: () => void;
}

interface AppErrorBoundaryState {
  caughtError: Error | null;
}

export function ErrorFallbackCard({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const theme = getAppTheme('light');

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.tokens.colors.background }]}>
      <Card style={styles.card}>
        <Text variant="caption" tone="danger" style={styles.badge}>
          UNEXPECTED ERROR
        </Text>
        <Text variant="heading">Something went wrong</Text>
        <Text variant="body" tone="secondary">
          {error.message || 'An unexpected rendering error occurred.'}
        </Text>
        {onRetry ? <Button title="Try Again" size="primary" onPress={onRetry} /> : null}
      </Card>
    </SafeAreaView>
  );
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  override state: AppErrorBoundaryState = { caughtError: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { caughtError: error };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Keep error details redacted from external logs
  }

  private handleReset = () => {
    this.setState({ caughtError: null });
    this.props.retry?.();
  };

  override render() {
    const activeError = this.props.error ?? this.state.caughtError;
    if (activeError) {
      return (
        <View style={styles.flex}>
          <ErrorFallbackCard error={activeError} onRetry={this.handleReset} />
        </View>
      );
    }
    return this.props.children ?? null;
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  root: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    gap: 12,
  },
  badge: {
    letterSpacing: 0.8,
  },
});
