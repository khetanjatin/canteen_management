import { useRouter } from 'expo-router';
import { Bell, IndianRupee, Lock, LockOpen, Users } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Canteen } from '@gla-canteen/shared';
import { AdminCanteenPill } from '@/components/admin/admin-canteen-selector';
import { LockUnlockModal } from '@/components/admin/lock-unlock-modal';
import { AccountHeaderButton } from '@/components/layout/mobile-headers';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  ListRow,
  Screen,
  SectionHeader,
  SkeletonCardList,
  Text,
} from '@/components/ui';
import { useAdminAlertsInboxQuery } from '@/hooks/use-admin-people-queries';
import { canLockCanteen, canUnlockCanteen } from '@/lib/admin-helpers';
import { computeAlertCounts } from '@/lib/admin-people-helpers';
import { formatDisplayDate, useAppTheme } from '@/lib/theme';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { useAuth } from '@/providers/auth-provider';
import { useServerTime } from '@/providers/server-time-provider';
import { useVersionGate } from '@/providers/version-gate-provider';

export default function AdminHomeScreen() {
  const theme = useAppTheme();
  const router = useRouter();
  const { profile } = useAuth();
  const serverTime = useServerTime();
  const { gate } = useVersionGate();
  const { canteens, selectedCanteenId, setSelectedCanteenId, isFetching, refetchCanteens } =
    useAdminCanteen();
  const alertsQuery = useAdminAlertsInboxQuery();
  const activeAlertsCount = computeAlertCounts(alertsQuery.data ?? []).active;
  const [modalCanteen, setModalCanteen] = useState<Canteen | null>(null);

  const allowUnlock = canUnlockCanteen(profile?.role);
  const allowLock = canLockCanteen(profile?.role);
  const isSuperAdmin = profile?.role === 'super_admin';

  function handleRefresh() {
    void refetchCanteens();
    void serverTime.refreshServerTime();
    void alertsQuery.refetch();
  }

  function openRoute(
    canteenId: string,
    route: '/(admin)/stock' | '/(admin)/supplies' | '/(admin)/sales',
  ) {
    setSelectedCanteenId(canteenId);
    router.push(route);
  }

  return (
    <Screen
      collapsingTitle="Canteens"
      collapsingSubtitle={`${formatDisplayDate(serverTime.businessDate)} • ${serverTime.timezone}`}
      headerRight={
        <View style={styles.headerRight}>
          <AdminCanteenPill />
          <AccountHeaderButton group="admin" />
        </View>
      }
      refreshing={isFetching || serverTime.isFetching}
      onRefresh={handleRefresh}
    >
      {gate.updateAvailable && (
        <Card
          padding={12}
          style={{ backgroundColor: theme.colors.warningBg, borderColor: '#FDE68A' }}
        >
          <View style={styles.rowBetween}>
            <Text variant="small" style={{ color: theme.colors.warning, fontWeight: '600' }}>
              Optional update v{gate.currentVersion} is available.
            </Text>
            <Badge label="Update" tone="warning" />
          </View>
        </Card>
      )}

      <SectionHeader title={isSuperAdmin ? 'People, Payroll & Alerts' : 'People & Alerts'} />
      <Card padding={0} style={styles.grouped}>
        <ListRow
          padded
          title="Staff Directory"
          subtitle="Employee attendance %, calendars & advances"
          left={<Users size={18} color={theme.tokens.colors.accent.solid} />}
          chevron
          divider
          onPress={() => router.push('/(admin)/staff')}
        />
        {isSuperAdmin ? (
          <ListRow
            padded
            title="Payroll Summary"
            subtitle="Monthly runs & read-only payslips"
            left={<IndianRupee size={18} color={theme.tokens.colors.accent.solid} />}
            chevron
            divider
            onPress={() => router.push('/(admin)/payroll')}
          />
        ) : null}
        <ListRow
          padded
          title="Alerts Inbox"
          subtitle="Attendance, overtime & advance flags"
          left={
            <Bell
              size={18}
              color={activeAlertsCount > 0 ? theme.colors.danger : theme.tokens.colors.accent.solid}
            />
          }
          badge={
            activeAlertsCount > 0 ? (
              <Badge label={`${activeAlertsCount} active`} tone="danger" />
            ) : (
              <Badge label="All clear" tone="success" />
            )
          }
          chevron
          onPress={() => router.push('/(admin)/alerts')}
        />
      </Card>

      <SectionHeader title={`All Canteens (${canteens.length})`} />
      {canteens.length === 0 && isFetching ? (
        <SkeletonCardList count={3} />
      ) : canteens.length === 0 ? (
        <ErrorState message="Unable to load canteens." onRetry={handleRefresh} />
      ) : (
        canteens.map((canteen) => {
          const isSelected = canteen.id === selectedCanteenId;
          const canControlLock = canteen.is_locked ? allowUnlock : allowLock;
          return (
            <Pressable key={canteen.id} onPress={() => setSelectedCanteenId(canteen.id)}>
              <Card
                padding={14}
                style={[
                  styles.canteenCard,
                  isSelected
                    ? { borderColor: theme.tokens.colors.accent.solid, borderWidth: 1.5 }
                    : undefined,
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={styles.canteenMeta}>
                    <Text variant="title">{canteen.name}</Text>
                    <Text variant="small" tone="secondary">
                      {canteen.location} • {canteen.type.toUpperCase()} •{' '}
                      {canteen.track_stock ? 'Stock tracked' : 'Main Hub'}
                    </Text>
                  </View>
                  <Badge
                    label={canteen.is_locked ? 'Locked' : 'Open'}
                    tone={canteen.is_locked ? 'locked' : 'success'}
                  />
                </View>

                {canteen.is_locked && canteen.lock_reason && (
                  <Text variant="small" tone="warning">
                    Lock reason: {canteen.lock_reason}
                  </Text>
                )}

                <View style={styles.actionsRow}>
                  <Button
                    title="Stock"
                    variant="secondary"
                    size="compact"
                    style={styles.flexBtn}
                    onPress={() => openRoute(canteen.id, '/(admin)/stock')}
                  />
                  <Button
                    title="Supplies"
                    variant="secondary"
                    size="compact"
                    style={styles.flexBtn}
                    onPress={() => openRoute(canteen.id, '/(admin)/supplies')}
                  />
                  <Button
                    title="Sales"
                    variant="secondary"
                    size="compact"
                    style={styles.flexBtn}
                    onPress={() => openRoute(canteen.id, '/(admin)/sales')}
                  />
                </View>

                <Button
                  title={
                    canteen.is_locked
                      ? allowUnlock
                        ? 'Unlock Canteen'
                        : 'Locked (Super Admin Only)'
                      : 'Lock Canteen'
                  }
                  variant={canteen.is_locked ? 'primary' : 'danger'}
                  size="compact"
                  disabled={!canControlLock}
                  icon={
                    canteen.is_locked ? (
                      <LockOpen size={14} color="#FFFFFF" />
                    ) : (
                      <Lock size={14} color="#FFFFFF" />
                    )
                  }
                  onPress={() => setModalCanteen(canteen)}
                />
              </Card>
            </Pressable>
          );
        })
      )}

      {modalCanteen && (
        <LockUnlockModal
          key={modalCanteen.id + String(modalCanteen.is_locked)}
          visible={Boolean(modalCanteen)}
          canteen={modalCanteen}
          role={profile?.role}
          onClose={() => setModalCanteen(null)}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  grouped: { overflow: 'hidden' },
  canteenCard: { gap: 10 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  canteenMeta: { flex: 1, gap: 2 },
  actionsRow: { flexDirection: 'row', gap: 8 },
  flexBtn: { flex: 1 },
});
