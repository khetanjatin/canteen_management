import { AlertTriangle, Clock, RefreshCw, X } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Text } from '@/components/ui';
import type { RejectedQueueRecord } from '@/lib/attendance-queue';
import { useAppTheme } from '@/lib/theme';

interface AttendanceRetryBannerProps {
  queuedCount: number;
  flushing: boolean;
  rejectedErrors: RejectedQueueRecord[];
  onRetry: () => void;
  onDismissRejected: () => void;
}

export function AttendanceRetryBanner({
  queuedCount,
  flushing,
  rejectedErrors,
  onRetry,
  onDismissRejected,
}: AttendanceRetryBannerProps) {
  const theme = useAppTheme();

  if (queuedCount === 0 && rejectedErrors.length === 0) return null;

  return (
    <View style={styles.container}>
      {queuedCount > 0 && (
        <Card
          padding={12}
          style={{
            backgroundColor: theme.colors.warningBg,
            borderColor: '#FDE68A',
          }}
        >
          <View style={styles.rowBetween}>
            <View style={styles.titleRow}>
              <Clock size={15} color={theme.colors.warning} />
              <Text variant="bodyStrong" style={{ color: theme.colors.warning }}>
                Pending Sync Queue
              </Text>
            </View>
            <Badge label={`${queuedCount} queued`} tone="warning" />
          </View>
          <Text variant="small" style={{ color: theme.colors.warning }}>
            Saved offline because of a slow or disconnected network. Retries automatically on
            reconnect.
          </Text>
          <View style={styles.actions}>
            <Button
              title={flushing ? 'Syncing...' : 'Retry Now'}
              variant="secondary"
              size="compact"
              loading={flushing}
              icon={<RefreshCw size={14} color={theme.colors.textPrimary} />}
              onPress={onRetry}
            />
          </View>
        </Card>
      )}

      {rejectedErrors.length > 0 && (
        <Card
          padding={12}
          style={{
            backgroundColor: theme.colors.dangerBg,
            borderColor: '#FECACA',
          }}
        >
          <View style={styles.rowBetween}>
            <View style={styles.titleRow}>
              <AlertTriangle size={15} color={theme.colors.danger} />
              <Text variant="bodyStrong" style={{ color: theme.colors.danger }}>
                {rejectedErrors.length} Entry Rejected
              </Text>
            </View>
            <Button
              title="Dismiss"
              variant="ghost"
              size="compact"
              icon={<X size={14} color={theme.colors.textSecondary} />}
              onPress={onDismissRejected}
            />
          </View>
          {rejectedErrors.slice(0, 3).map((err, idx) => (
            <Text key={`${err.staff_id}-${idx}`} variant="small" tone="danger">
              • {err.business_date}: {err.reason}
            </Text>
          ))}
        </Card>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actions: {
    alignItems: 'flex-start',
    marginTop: 2,
  },
});
