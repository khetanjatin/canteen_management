import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AdminCanteenPill } from '@/components/admin/admin-canteen-selector';
import { AccountHeaderButton, BackHeader } from '@/components/layout/mobile-headers';
import { SegmentedControl } from '@/components/ui';
import { useAppTheme } from '@/lib/theme';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { CanteenSalesPane } from './CanteenSalesPane';
import { CanteenStockPane } from './CanteenStockPane';
import { CanteenSuppliesPane } from './CanteenSuppliesPane';

type WorkspaceTab = 'sales' | 'supplies' | 'stock';

function parseTab(raw: string | string[] | undefined): WorkspaceTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'supplies' || val === 'stock') return val;
  return 'sales';
}

export function CanteenWorkspaceView({ group }: { group: 'admin' | 'manager' }) {
  const theme = useAppTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ canteenId?: string; tab?: string }>();
  const { canteens, selectedCanteenId, selectedCanteen, setSelectedCanteenId } = useAdminCanteen();

  const paramId = Array.isArray(params.canteenId) ? params.canteenId[0] : params.canteenId;
  const activeTab = parseTab(params.tab);

  useEffect(() => {
    if (paramId && paramId !== selectedCanteenId && canteens.some((c) => c.id === paramId)) {
      setSelectedCanteenId(paramId);
    }
  }, [canteens, paramId, selectedCanteenId, setSelectedCanteenId]);

  const effectiveCanteen = selectedCanteen ?? canteens.find((c) => c.id === paramId) ?? null;
  const effectiveId = effectiveCanteen?.id ?? paramId ?? selectedCanteenId;

  return (
    <SafeAreaView
      edges={group === 'manager' ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.tokens.colors.background }]}
    >
      <BackHeader
        title={effectiveCanteen?.name ?? 'Canteen'}
        subtitle={
          effectiveCanteen
            ? `${effectiveCanteen.location} • ${effectiveCanteen.is_locked ? 'Locked' : 'Open'}`
            : 'Sales, supply & stock'
        }
        onBack={() =>
          router.canGoBack()
            ? router.back()
            : router.replace(group === 'admin' ? '/(admin)' : '/(manager)')
        }
        right={
          <View style={styles.headerRight}>
            <AdminCanteenPill />
            <AccountHeaderButton group={group} />
          </View>
        }
      />

      <View
        style={[
          styles.tabBarStrip,
          {
            backgroundColor: theme.tokens.colors.background,
            borderBottomColor: theme.tokens.colors.border,
          },
        ]}
      >
        <SegmentedControl
          value={activeTab}
          onChange={(next) => router.setParams({ tab: next })}
          options={[
            { value: 'sales', label: 'Sales' },
            { value: 'supplies', label: 'Supply' },
            { value: 'stock', label: 'Stock' },
          ]}
        />
      </View>

      <View style={styles.pane}>
        {activeTab === 'sales' ? (
          <CanteenSalesPane canteenId={effectiveId} canteen={effectiveCanteen} />
        ) : activeTab === 'supplies' ? (
          <CanteenSuppliesPane canteenId={effectiveId} canteen={effectiveCanteen} />
        ) : (
          <CanteenStockPane canteenId={effectiveId} canteen={effectiveCanteen} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabBarStrip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  pane: { flex: 1 },
});
