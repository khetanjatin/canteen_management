import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronDown, Lock } from 'lucide-react-native';
import { Badge, LockBanner, Text } from '@/components/ui';
import { hapticLight } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';

export function AdminCanteenPill() {
  const theme = useAppTheme();
  const { selectedCanteen, openPicker } = useAdminCanteen();
  const locked = Boolean(selectedCanteen?.is_locked);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Switch canteen, current: ${selectedCanteen?.name ?? 'Select'}`}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      onPress={() => {
        hapticLight();
        openPicker();
      }}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: locked ? theme.tokens.colors.locked.soft : theme.tokens.colors.surface,
          borderColor: locked ? '#FDE68A' : theme.tokens.colors.border,
          borderRadius: theme.tokens.radii.full,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      {locked ? <Lock size={12} color={theme.tokens.colors.locked.text} /> : null}
      <Text
        variant="small"
        style={{
          fontWeight: '600',
          color: locked ? theme.tokens.colors.locked.text : theme.tokens.colors.textPrimary,
          maxWidth: 140,
        }}
        numberOfLines={1}
      >
        {selectedCanteen?.name ?? 'Select canteen'}
      </Text>
      <ChevronDown
        size={14}
        color={locked ? theme.tokens.colors.locked.text : theme.tokens.colors.textSecondary}
      />
    </Pressable>
  );
}

export function AdminCanteenSelector({
  includeLockBanner = true,
}: {
  includeLockBanner?: boolean;
}) {
  const { selectedCanteen } = useAdminCanteen();

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AdminCanteenPill />
        {selectedCanteen ? (
          <Badge
            label={selectedCanteen.track_stock ? 'Tracked' : 'Main Hub'}
            tone={selectedCanteen.track_stock ? 'accent' : 'neutral'}
          />
        ) : null}
      </View>
      {includeLockBanner && selectedCanteen?.is_locked ? (
        <LockBanner
          title={`${selectedCanteen.name} is locked`}
          reason={selectedCanteen.lock_reason}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: 36,
    paddingHorizontal: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
});
