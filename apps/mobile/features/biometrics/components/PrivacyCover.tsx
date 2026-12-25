import { BlurView } from 'expo-blur';
import { ShieldCheck } from 'lucide-react-native';
import { Platform, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ui';
import { useAppTheme } from '@/lib/theme';

export function PrivacyOverlay({ visible }: { visible: boolean }) {
  const theme = useAppTheme();

  if (!visible) {
    return null;
  }

  return (
    <View
      style={[styles.overlay, { backgroundColor: theme.tokens.colors.background }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {Platform.OS !== 'web' ? (
        <BlurView intensity={65} tint="light" style={StyleSheet.absoluteFill} />
      ) : null}
      <View
        style={[
          styles.badgeBox,
          {
            backgroundColor: theme.tokens.colors.accent.soft,
            borderColor: '#CCFBF1',
            borderRadius: theme.tokens.radii.lg,
          },
        ]}
      >
        <ShieldCheck size={28} color={theme.tokens.colors.accent.solid} />
      </View>
      <Text variant="title">GLA Canteen</Text>
      <Text variant="caption" tone="muted">
        Protected session
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  badgeBox: {
    width: 60,
    height: 60,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
