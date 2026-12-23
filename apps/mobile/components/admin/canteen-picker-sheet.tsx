import { StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import type { Canteen } from '@gla-canteen/shared';
import { Badge, BottomSheet, ListRow } from '@/components/ui';
import { hapticSelection } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';

const PICKER_SNAP_POINTS = ['55%', '80%'] as const;

export function CanteenPickerSheet({
  open,
  onClose,
  canteens,
  selectedCanteenId,
  onSelectCanteen,
}: {
  open: boolean;
  onClose: () => void;
  canteens: readonly Canteen[];
  selectedCanteenId: string | null;
  onSelectCanteen: (canteenId: string) => void;
}) {
  const theme = useAppTheme();
  const activeCanteens = canteens.filter((c) => c.is_active);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Select Canteen"
      subtitle="Switch active canteen for Sales, Stock, Supplies & Attendance"
      snapPoints={PICKER_SNAP_POINTS}
    >
      <View style={styles.sheetList}>
        {activeCanteens.map((c, idx) => {
          const isSelected = c.id === selectedCanteenId;
          return (
            <ListRow
              key={c.id}
              title={c.name}
              subtitle={`${c.type.toUpperCase()} · ${c.track_stock ? 'Stock tracked' : 'Untracked'}`}
              divider={idx < activeCanteens.length - 1}
              badge={
                c.is_locked ? (
                  <Badge label="Locked" tone="locked" />
                ) : (
                  <Badge label="Open" tone="success" />
                )
              }
              left={
                isSelected ? (
                  <Check size={16} color={theme.tokens.colors.accent.solid} />
                ) : (
                  <View style={styles.checkSpacer} />
                )
              }
              onPress={() => {
                hapticSelection();
                onSelectCanteen(c.id);
                onClose();
              }}
            />
          );
        })}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sheetList: { gap: 2 },
  checkSpacer: { width: 16 },
});
