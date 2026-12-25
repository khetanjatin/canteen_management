import { useRouter } from 'expo-router';
import { Boxes, PackagePlus, ReceiptIndianRupee } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { CanteenListHome } from '@/components/canteen-workspace/CanteenListHome';
import { AccountHeaderButton } from '@/components/layout/mobile-headers';
import {
  Badge,
  Card,
  ErrorState,
  ListRow,
  LockBanner,
  Screen,
  SectionHeader,
  SkeletonCardList,
  StatTile,
  Text,
} from '@/components/ui';
import { useCanteenByIdQuery } from '@/hooks/use-canteen-queries';
import { useAppTheme, formatDisplayDate } from '@/lib/theme';
import { useAuth } from '@/providers/auth-provider';
import { useServerTime } from '@/providers/server-time-provider';

export default function ManagerHomeScreen() {
  const theme = useAppTheme();
  const router = useRouter();
  const { profile } = useAuth();
  const serverTime = useServerTime();
  const canteenQuery = useCanteenByIdQuery(profile?.canteen_id);
  const canteen = canteenQuery.data;

  if (profile?.role === 'manager' && !profile.canteen_id) {
    return <CanteenListHome group="manager" />;
  }

  function handleRefresh() {
    void canteenQuery.refetch();
    void serverTime.refreshServerTime();
  }

  return (
    <Screen
      collapsingTitle={canteen?.name ?? 'Canteen Overview'}
      collapsingSubtitle={`${formatDisplayDate(serverTime.businessDate)} • ${serverTime.timezone}`}
      headerRight={<AccountHeaderButton group="manager" />}
      refreshing={canteenQuery.isFetching || serverTime.isFetching}
      onRefresh={handleRefresh}
    >
      {canteenQuery.isLoading ? (
        <SkeletonCardList count={3} />
      ) : canteenQuery.isError ? (
        <ErrorState
          message={
            canteenQuery.error instanceof Error
              ? canteenQuery.error.message
              : 'Unable to load canteen'
          }
          onRetry={handleRefresh}
        />
      ) : (
        <>
          {canteen?.is_locked && <LockBanner reason={canteen.lock_reason} />}

          <Card padding={14} style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.metaCol}>
                <Text variant="bodyStrong">Canteen Status</Text>
                <Text variant="small" tone="secondary">
                  Cutoff at {String(serverTime.cutoff).padStart(2, '0')}:00 local
                </Text>
              </View>
              <Badge
                label={canteen?.is_locked ? 'Locked' : 'Open'}
                tone={canteen?.is_locked ? 'locked' : 'success'}
              />
            </View>

            <View style={styles.tileRow}>
              <StatTile label="Business Date" value={formatDisplayDate(serverTime.businessDate)} />
              <StatTile
                label="Stock Tracking"
                value={canteen?.track_stock ? 'Enabled' : 'Main Hub'}
                tone={canteen?.track_stock ? 'accent' : 'primary'}
              />
            </View>
          </Card>

          <SectionHeader title="Daily Operations" />
          <Card padding={0} style={styles.grouped}>
            <ListRow
              padded
              title="Daily Sales"
              subtitle="Enter items, cash/online split & reconciliation"
              left={<ReceiptIndianRupee size={18} color={theme.tokens.colors.accent.solid} />}
              chevron
              divider
              onPress={() => router.push('/(manager)/sales')}
            />
            <ListRow
              padded
              title="Stock & Inventory"
              subtitle="Current balances, alerts & 30-day ledger"
              left={<Boxes size={18} color={theme.tokens.colors.accent.solid} />}
              chevron
              divider
              onPress={() => router.push('/(manager)/stock')}
            />
            <ListRow
              padded
              title="Inbound Supplies"
              subtitle="Receive stock transfers or record corrections"
              left={<PackagePlus size={18} color={theme.tokens.colors.accent.solid} />}
              chevron
              onPress={() => router.push('/(manager)/supplies')}
            />
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  metaCol: { flex: 1, gap: 2 },
  tileRow: { flexDirection: 'row', gap: 10 },
  grouped: { overflow: 'hidden' },
});
