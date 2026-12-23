import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { ChevronRight } from 'lucide-react-native';
import Animated, {
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { hapticLight } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';
import { Text } from './text';

export function Screen({
  children,
  scroll = true,
  padded,
  safeBottom = false,
  refreshing = false,
  onRefresh,
  header,
  footer,
  edges,
  contentStyle,
  collapsingTitle,
  collapsingSubtitle,
  headerRight,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  safeBottom?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  header?: ReactNode;
  footer?: ReactNode;
  edges?: readonly Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  collapsingTitle?: string;
  collapsingSubtitle?: string;
  headerRight?: ReactNode;
}) {
  const theme = useAppTheme();
  const scrollY = useSharedValue(0);
  const resolvedEdges: readonly Edge[] =
    edges ??
    (safeBottom && !footer ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']);
  const usePadding = padded ?? scroll;

  const onAnimatedScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.value = event.contentOffset.y;
    },
  });

  const miniHeaderStyle = useAnimatedStyle(() => {
    const opacity = interpolate(scrollY.value, [18, 48], [0, 1], 'clamp');
    return { opacity };
  });

  const largeTitleStyle = useAnimatedStyle(() => {
    const opacity = interpolate(scrollY.value, [0, 42], [1, 0], 'clamp');
    const translateY = interpolate(scrollY.value, [0, 42], [0, -8], 'clamp');
    return { opacity, transform: [{ translateY }] };
  });

  const handleLegacyScroll = (_e: NativeSyntheticEvent<NativeScrollEvent>) => undefined;

  return (
    <SafeAreaView
      edges={resolvedEdges}
      style={[styles.safe, { backgroundColor: theme.tokens.colors.background }]}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
      >
        {collapsingTitle ? (
          <View
            style={[
              styles.collapsingTopBar,
              {
                borderBottomColor: theme.tokens.colors.border,
                backgroundColor: theme.tokens.colors.background,
              },
            ]}
          >
            <Animated.View style={[styles.collapsingTopTitle, miniHeaderStyle]}>
              <Text variant="title" numberOfLines={1}>
                {collapsingTitle}
              </Text>
            </Animated.View>
            {headerRight ? <View style={styles.headerRight}>{headerRight}</View> : null}
          </View>
        ) : header ? (
          header
        ) : null}

        {scroll ? (
          <Animated.ScrollView
            style={styles.flex}
            contentContainerStyle={[
              styles.scrollContent,
              { padding: theme.tokens.pagePadding },
              contentStyle,
            ]}
            keyboardShouldPersistTaps="handled"
            onScroll={collapsingTitle ? onAnimatedScroll : handleLegacyScroll}
            scrollEventThrottle={16}
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={theme.tokens.colors.accent.solid}
                  colors={[theme.tokens.colors.accent.solid]}
                />
              ) : undefined
            }
          >
            {collapsingTitle ? (
              <Animated.View style={[styles.largeTitleWrap, largeTitleStyle]}>
                <View style={styles.largeTitleRow}>
                  <View style={styles.flex}>
                    <Text variant="heading">{collapsingTitle}</Text>
                    {collapsingSubtitle ? (
                      <Text variant="small" tone="secondary" style={{ marginTop: 2 }}>
                        {collapsingSubtitle}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </Animated.View>
            ) : null}
            {children}
          </Animated.ScrollView>
        ) : (
          <View
            style={[
              styles.flex,
              usePadding
                ? { paddingHorizontal: theme.tokens.pagePadding, paddingTop: 12, gap: 12 }
                : undefined,
              contentStyle,
            ]}
          >
            {collapsingTitle ? (
              <View
                style={[
                  styles.largeTitleRow,
                  !usePadding && { paddingHorizontal: 16, paddingTop: 12 },
                ]}
              >
                <View style={styles.flex}>
                  <Text variant="heading">{collapsingTitle}</Text>
                  {collapsingSubtitle ? (
                    <Text variant="small" tone="secondary" style={{ marginTop: 2 }}>
                      {collapsingSubtitle}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}
            {children}
          </View>
        )}

        {footer}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Card({
  children,
  padding = 16,
  style,
}: {
  children: ReactNode;
  padding?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.tokens.colors.background,
          borderColor: theme.tokens.colors.border,
          borderRadius: theme.tokens.radii.lg,
          borderWidth: theme.tokens.borderWidth,
          padding,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function SectionHeader({
  title,
  right,
  style,
}: {
  title: string;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.sectionHeader, style]}>
      <Text variant="small" tone="secondary" style={styles.sectionTitle}>
        {title.toUpperCase()}
      </Text>
      {right}
    </View>
  );
}

export function StatTile({
  label,
  value,
  subtitle,
  tone = 'primary',
  style,
}: {
  label: string;
  value: string | number;
  subtitle?: string;
  tone?: 'primary' | 'accent' | 'success' | 'warning' | 'danger' | 'locked';
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={[
        styles.statTile,
        {
          backgroundColor: theme.tokens.colors.surface,
          borderColor: theme.tokens.colors.border,
          borderRadius: theme.tokens.radii.md,
        },
        style,
      ]}
    >
      <Text variant="caption" tone="secondary" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="title" tabular tone={tone} numberOfLines={1}>
        {value}
      </Text>
      {subtitle ? (
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

export function ListRow({
  title,
  subtitle,
  rightValue,
  rightSubtitle,
  left,
  badge,
  chevron = false,
  padded = false,
  onPress,
  divider = false,
  disabled = false,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  rightValue?: string;
  rightSubtitle?: string;
  left?: ReactNode;
  badge?: ReactNode;
  chevron?: boolean;
  padded?: boolean;
  onPress?: () => void;
  divider?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const theme = useAppTheme();

  const inner = (
    <View
      style={[
        styles.listRow,
        padded && styles.listRowPadded,
        divider
          ? { borderBottomWidth: 1, borderBottomColor: theme.tokens.colors.border }
          : undefined,
      ]}
    >
      {left ? <View style={styles.listRowLeft}>{left}</View> : null}
      <View style={styles.listRowMiddle}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="small" tone="secondary" numberOfLines={3}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {rightValue || rightSubtitle || badge || chevron ? (
        <View style={styles.listRowRightWrap}>
          <View style={styles.listRowRightText}>
            {rightValue ? (
              <Text variant="bodyStrong" tabular align="right" numberOfLines={1}>
                {rightValue}
              </Text>
            ) : null}
            {rightSubtitle ? (
              <Text variant="caption" tone="secondary" tabular align="right" numberOfLines={1}>
                {rightSubtitle}
              </Text>
            ) : null}
            {badge ? <View style={styles.listRowBadge}>{badge}</View> : null}
          </View>
          {chevron ? <ChevronRight size={16} color={theme.tokens.colors.textMuted} /> : null}
        </View>
      ) : null}
    </View>
  );

  if (!onPress) {
    return inner;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      disabled={disabled}
      onPress={() => {
        hapticLight();
        onPress();
      }}
      style={({ pressed }) => ({ opacity: disabled ? 0.5 : pressed ? 0.72 : 1 })}
    >
      {inner}
    </Pressable>
  );
}

export function StickyActionBar({
  children,
  safeBottom = false,
  style,
}: {
  children: ReactNode;
  safeBottom?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.stickyBar,
        {
          backgroundColor: theme.tokens.colors.background,
          borderTopColor: theme.tokens.colors.border,
          paddingBottom: safeBottom ? Math.max(insets.bottom, 12) : 12,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function StaticScrollWrap({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[{ padding: 16, gap: 12 }, style]}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  scrollContent: { gap: 12, paddingBottom: 28 },
  collapsingTopBar: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  collapsingTopTitle: { flex: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  largeTitleWrap: { marginBottom: 4 },
  largeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  card: { gap: 10 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: {
    fontWeight: '600',
    letterSpacing: 0.7,
  },
  statTile: {
    flex: 1,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  listRow: {
    minHeight: 54,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  listRowPadded: {
    paddingHorizontal: 16,
  },
  listRowLeft: { justifyContent: 'center', alignItems: 'center' },
  listRowMiddle: { flex: 1, gap: 4, minWidth: 0 },
  listRowRightWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  listRowRightText: { alignItems: 'flex-end', justifyContent: 'center', gap: 3 },
  listRowBadge: { alignItems: 'flex-end' },
  stickyBar: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
});
