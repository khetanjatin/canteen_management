import { StyleSheet, View } from 'react-native';
import { Badge, Button, Card, Text } from '@/components/ui';
import type { AdminAlertItemView } from '@/hooks/use-admin-people-queries';
import { classifyAlertBucket } from '@/lib/admin-people-helpers';
import { formatDisplayDate } from '@/lib/theme';

export function AlertActionCard({
  alert,
  busy,
  onResolve,
  onSnooze24h,
  onReopen,
}: {
  alert: AdminAlertItemView;
  busy: boolean;
  onResolve: () => void;
  onSnooze24h: () => void;
  onReopen: () => void;
}) {
  const bucket = classifyAlertBucket(alert);
  const sevTone = alert.severity === 'critical' || alert.severity === 'high' ? 'danger' : 'warning';

  return (
    <Card padding={14} style={styles.card}>
      <View style={styles.rowBetween}>
        <View style={styles.leftBadges}>
          <Badge label={alert.rule_key.replace(/_/g, ' ')} tone={sevTone} />
          <Badge
            label={bucket}
            tone={bucket === 'resolved' ? 'success' : bucket === 'snoozed' ? 'neutral' : sevTone}
          />
        </View>
        <Text variant="caption" tone="muted">
          {formatDisplayDate(alert.created_at.slice(0, 10))}
        </Text>
      </View>

      <Text variant="bodyStrong">{alert.message}</Text>

      <Text variant="small" tone="secondary">
        {alert.canteen_name ?? 'All Canteens'}
        {alert.staff_name ? ` • ${alert.staff_name} (${alert.employee_code ?? ''})` : ''}
      </Text>

      {bucket === 'snoozed' && alert.snoozed_until && (
        <Text variant="small" tone="warning">
          Snoozed until {alert.snoozed_until.slice(0, 16).replace('T', ' ')} UTC
        </Text>
      )}

      {bucket === 'resolved' && (
        <Text variant="small" tone="success">
          Resolved {alert.resolved_at ? formatDisplayDate(alert.resolved_at.slice(0, 10)) : ''}
          {alert.resolved_by_label ? ` by ${alert.resolved_by_label}` : ''}
          {alert.resolution_note ? ` — "${alert.resolution_note}"` : ''}
        </Text>
      )}

      <View style={styles.actions}>
        {bucket === 'resolved' ? (
          <Button
            title="Reopen"
            variant="secondary"
            size="compact"
            disabled={busy}
            style={{ flex: 1 }}
            onPress={onReopen}
          />
        ) : (
          <>
            <Button
              title="Resolve"
              variant="primary"
              size="compact"
              disabled={busy}
              style={{ flex: 1 }}
              onPress={onResolve}
            />
            <Button
              title="Snooze 24h"
              variant="secondary"
              size="compact"
              disabled={busy}
              style={{ flex: 1 }}
              onPress={onSnooze24h}
            />
          </>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  leftBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
});
