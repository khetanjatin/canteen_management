import { useRouter } from 'expo-router';
import {
  Bell,
  Building2,
  CheckCircle2,
  ChevronRight,
  IndianRupee,
  Lock,
  LockOpen,
  Users,
} from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Canteen } from '@gla-canteen/shared';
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
import { hapticLight } from '@/lib/haptics';
import { formatDisplayDate, useAppTheme } from '@/lib/theme';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { useAuth } from '@/providers/auth-provider';
import { useServerTime } from '@/providers/server-time-provider';
import { useVersionGate } from '@/providers/version-gate-provider';

export function CanteenListHome({ group }: { group: 'admin' | 'manager' }) {
  const theme = useAppTheme();
  const router = useRouter();
  const { profile } = useAuth();
  const serverTime = useServerTime();
  const { gate } = useVersionGate();
  const { canteens, selectedCanteenId, setSelectedCanteenId, isFetching, refetchCanteens } =
    useAdminCanteen();
  const isAdminPlus = profile?.role === 'admin' || profile?.role === 'super_admin';
  const isSuperAdmin = profile?.role === 'super_admin';
  const alertsQuery = useAdminAlertsInboxQuery(isAdminPlus);
  const activeAlertsCount = isAdminPlus ? computeAlertCounts(alertsQuery.data ?? []).active : 0;
  const [modalCanteen, setModalCanteen] = useState<Canteen | null>(null);

  const allowUnlock = canUnlockCanteen(profile?.role);
  const allowLock = canLockCanteen(profile?.role);

  function handleRefresh() {
    void refetchCanteens();
    void serverTime.refreshServerTime();
    if (isAdminPlus) void alertsQuery.refetch();
  }

  function openCanteenWorkspace(canteenId: string, tab: 'sales' | 'supplies' | 'stock' = 'sales') {
    hapticLight();
    setSelectedCanteenId(canteenId);
    router.push({
      pathname: group === 'admin' ? '/(admin)/canteen' : '/(manager)/canteen',
      params: { canteenId, tab },
    });
  }

  return (
    <Screen
      safeBottom={group === 'manager'}
      collapsingTitle="Canteens"
      collapsingSubtitle={`${formatDisplayDate(serverTime.businessDate)} • ${serverTime.timezone}`}
      headerRight={<AccountHeaderButton group={group} />}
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

      {isAdminPlus ? (
        <>
          <SectionHeader title="Attendance" />
          <Card padding={0} style={styles.grouped}>
            <ListRow
              padded
              title="Attend — Staff Register"
              subtitle="Mark today's attendance & review staff history"
              left={<CheckCircle2 size={20} color={theme.tokens.colors.accent.solid} />}
              badge={<Badge label="All Staff" tone="accent" />}
              chevron
              onPress={() => {
                hapticLight();
                router.push('/(admin)/attendance');
              }}
            />
          </Card>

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
                  color={
                    activeAlertsCount > 0 ? theme.colors.danger : theme.tokens.colors.accent.solid
                  }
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
        </>
      ) : null}

      <SectionHeader title={`All Canteens (${canteens.length})`} />
      {canteens.length === 0 && isFetching ? (
        <SkeletonCardList count={3} />
      ) : canteens.length === 0 ? (
        <ErrorState message="Unable to load canteens." onRetry={handleRefresh} />
      ) : (
        canteens.map((canteen) => {
          const isSelected = canteen.id === selectedCanteenId;
          const canControlLock = isAdminPlus && (canteen.is_locked ? allowUnlock : allowLock);
          return (
            <Card
              key={canteen.id}
              padding={14}
              style={[
                styles.canteenCard,
                isSelected
                  ? { borderColor: theme.tokens.colors.accent.solid, borderWidth: 1.5 }
                  : undefined,
              ]}
            >
              <Pressable
                onPress={() => openCanteenWorkspace(canteen.id, 'sales')}
                accessibilityRole="button"
                accessibilityLabel={`Open ${canteen.name} workspace`}
                style={({ pressed }) => [styles.canteenPress, pressed && { opacity: 0.78 }]}
              >
                <View style={styles.rowBetween}>
                  <View
                    style={[
                      styles.iconTile,
                      {
                        backgroundColor: theme.tokens.colors.accent.soft,
                        borderRadius: theme.tokens.radii.md,
                      },
                    ]}
                  >
                    <Building2 size={18} color={theme.tokens.colors.accent.solid} />
                  </View>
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
                  <ChevronRight size={16} color={theme.tokens.colors.textMuted} />
                </View>

                {canteen.is_locked && canteen.lock_reason ? (
                  <Text variant="small" tone="warning" style={{ marginTop: 6 }}>
                    Lock reason: {canteen.lock_reason}
                  </Text>
                ) : null}
              </Pressable>

              {isAdminPlus ? (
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
              ) : null}
            </Card>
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
  grouped: { overflow: 'hidden' },
  canteenCard: { gap: 10 },
  canteenPress: { gap: 4 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  iconTile: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canteenMeta: { flex: 1, gap: 2 },
});
