import { useRouter } from 'expo-router';
import { Bell, RefreshCw } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { AlertActionCard } from '@/components/admin-people/alert-action-card';
import { BackHeader } from '@/components/layout/mobile-headers';
import {
  ConfirmSheet,
  EmptyState,
  ErrorState,
  Screen,
  SegmentedControl,
  SkeletonCardList,
  Button,
  useToast,
} from '@/components/ui';
import {
  useAdminAlertsInboxQuery,
  useEvaluateAlertsMutation,
  useReopenAlertMutation,
  useResolveAlertMutation,
  useSnoozeAlertMutation,
  type AdminAlertItemView,
} from '@/hooks/use-admin-people-queries';
import { classifyAlertBucket, computeAlertCounts } from '@/lib/admin-people-helpers';
import { hapticError, hapticSuccess } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';

type AlertFilter = 'active' | 'snoozed' | 'resolved' | 'all';

export default function AdminAlertsInboxScreen() {
  const theme = useAppTheme();
  const router = useRouter();
  const toast = useToast();
  const [filter, setFilter] = useState<AlertFilter>('active');
  const [resolvingAlert, setResolvingAlert] = useState<AdminAlertItemView | null>(null);

  const alertsQuery = useAdminAlertsInboxQuery();
  const evaluateMutation = useEvaluateAlertsMutation();
  const resolveMutation = useResolveAlertMutation();
  const snoozeMutation = useSnoozeAlertMutation();
  const reopenMutation = useReopenAlertMutation();

  const allAlerts = useMemo(() => alertsQuery.data ?? [], [alertsQuery.data]);
  const counts = useMemo(() => computeAlertCounts(allAlerts), [allAlerts]);
  const visibleAlerts = useMemo(
    () =>
      allAlerts.filter((a) => {
        if (filter === 'all') return true;
        return classifyAlertBucket(a) === filter;
      }),
    [allAlerts, filter],
  );

  const busy =
    evaluateMutation.isPending ||
    resolveMutation.isPending ||
    snoozeMutation.isPending ||
    reopenMutation.isPending;

  async function handleEvaluateNow() {
    try {
      const res = await evaluateMutation.mutateAsync();
      hapticSuccess();
      toast.success(
        `Evaluated ${res?.evaluated_rules ?? 0} rule(s); created ${res?.created_count ?? 0} new alert(s).`,
      );
    } catch (err) {
      hapticError();
      toast.error(err instanceof Error ? err.message : 'Alert evaluation failed.');
    }
  }

  async function handleConfirmResolve(note?: string) {
    if (!resolvingAlert) return;
    try {
      await resolveMutation.mutateAsync({
        alertId: resolvingAlert.id,
        note: note?.trim() || null,
      });
      hapticSuccess();
      toast.success('Alert resolved.');
      setResolvingAlert(null);
    } catch (err) {
      hapticError();
      toast.error(err instanceof Error ? err.message : 'Failed to resolve alert.');
    }
  }

  return (
    <Screen
      header={
        <BackHeader
          title={`Alerts (${counts.active})`}
          subtitle="Operational & HR notifications"
          onBack={() => router.replace('/(admin)')}
        />
      }
      refreshing={alertsQuery.isFetching}
      onRefresh={() => void alertsQuery.refetch()}
    >
      <SegmentedControl
        compact
        options={[
          { value: 'active', label: `Active (${counts.active})` },
          { value: 'snoozed', label: `Snoozed (${counts.snoozed})` },
          { value: 'resolved', label: `Done (${counts.resolved})` },
          { value: 'all', label: `All (${counts.total})` },
        ]}
        value={filter}
        onChange={setFilter}
      />

      <Button
        title="Evaluate Alert Rules Now"
        variant="secondary"
        size="compact"
        loading={evaluateMutation.isPending}
        icon={<RefreshCw size={14} color={theme.colors.textPrimary} />}
        onPress={() => void handleEvaluateNow()}
      />

      {alertsQuery.isLoading ? (
        <SkeletonCardList count={3} />
      ) : alertsQuery.isError ? (
        <ErrorState message="Unable to load alerts." onRetry={() => void alertsQuery.refetch()} />
      ) : visibleAlerts.length === 0 ? (
        <EmptyState
          icon={<Bell size={22} color={theme.colors.textMuted} />}
          title="No alerts in this view"
          message="Operational exceptions and rule triggers will appear here."
        />
      ) : (
        visibleAlerts.map((alert) => (
          <AlertActionCard
            key={alert.id}
            alert={alert}
            busy={busy}
            onResolve={() => setResolvingAlert(alert)}
            onSnooze24h={async () => {
              await snoozeMutation.mutateAsync({ alertId: alert.id, hours: 24 });
              hapticSuccess();
              toast.info('Alert snoozed for 24h.');
            }}
            onReopen={async () => {
              await reopenMutation.mutateAsync(alert.id);
              hapticSuccess();
              toast.info('Alert reopened.');
            }}
          />
        ))
      )}

      <ConfirmSheet
        open={Boolean(resolvingAlert)}
        onClose={() => setResolvingAlert(null)}
        title="Resolve Alert"
        message={resolvingAlert?.message ?? 'Mark this alert as resolved.'}
        confirmLabel="Confirm Resolve"
        reasonLabel="Resolution Note (optional)"
        reasonPlaceholder="e.g. Discussed with staff / schedule adjusted"
        loading={resolveMutation.isPending}
        onConfirm={(note) => void handleConfirmResolve(note)}
      />
    </Screen>
  );
}
