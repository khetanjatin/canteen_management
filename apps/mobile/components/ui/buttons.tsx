import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type Insets,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { hapticLight, hapticSelection } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';
import { Text } from './text';

const TOUCH_INSETS: Insets = { top: 6, bottom: 6, left: 6, right: 6 };

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'compact' | 'primary';

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'compact',
  disabled = false,
  loading = false,
  icon,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const theme = useAppTheme();
  const isDisabled = disabled || loading;

  const palette =
    variant === 'primary'
      ? {
          bg: theme.tokens.colors.accent.solid,
          fg: theme.tokens.colors.accent.onSolid,
          border: theme.tokens.colors.accent.solid,
        }
      : variant === 'danger'
        ? {
            bg: theme.tokens.colors.danger.solid,
            fg: theme.tokens.colors.danger.onSolid,
            border: theme.tokens.colors.danger.solid,
          }
        : variant === 'secondary'
          ? {
              bg: theme.tokens.colors.background,
              fg: theme.tokens.colors.textPrimary,
              border: theme.tokens.colors.border,
            }
          : {
              bg: 'transparent',
              fg: theme.tokens.colors.textSecondary,
              border: 'transparent',
            };

  const height = size === 'primary' ? 48 : 42;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      hitSlop={size === 'compact' ? { top: 4, bottom: 4, left: 4, right: 4 } : undefined}
      disabled={isDisabled}
      onPress={() => {
        hapticLight();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        {
          minHeight: height,
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderRadius: theme.tokens.radii.md,
          opacity: isDisabled ? 0.48 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={palette.fg} />
      ) : (
        <View style={styles.buttonInner}>
          {icon}
          <Text variant="bodyStrong" style={{ color: palette.fg, textAlign: 'center' }}>
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  disabled = false,
  variant = 'ghost',
  style,
}: {
  icon: ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  disabled?: boolean;
  variant?: 'ghost' | 'secondary';
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={TOUCH_INSETS}
      onPress={() => {
        hapticLight();
        onPress();
      }}
      style={({ pressed }) => [
        styles.iconButton,
        {
          backgroundColor:
            variant === 'secondary'
              ? theme.tokens.colors.background
              : pressed
                ? theme.tokens.colors.subtle
                : 'transparent',
          borderColor: variant === 'secondary' ? theme.tokens.colors.border : 'transparent',
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderRadius: theme.tokens.radii.md,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {icon}
    </Pressable>
  );
}

export function Chip({
  label,
  selected = false,
  onPress,
  count,
  style,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  count?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={count !== undefined ? `${label} (${count})` : label}
      hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
      onPress={() => {
        hapticSelection();
        onPress();
      }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.tokens.colors.accent.soft : theme.tokens.colors.surface,
          borderColor: selected ? theme.tokens.colors.accent.solid : theme.tokens.colors.border,
          borderRadius: theme.tokens.radii.full,
          opacity: pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      <Text
        variant="small"
        style={{
          color: selected ? theme.tokens.colors.accent.text : theme.tokens.colors.textSecondary,
          fontFamily: selected
            ? theme.tokens.typography.bodyStrong.fontFamily
            : theme.tokens.typography.small.fontFamily,
          fontWeight: selected ? '600' : '500',
        }}
        numberOfLines={1}
      >
        {label}
        {count !== undefined ? ` (${count})` : ''}
      </Text>
    </Pressable>
  );
}

export function ChipRow({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.chipRow, style]}
    >
      {children}
    </ScrollView>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  accessibilityLabel?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
  compact = true,
  style,
}: {
  options: readonly SegmentedOption<T>[];
  value: T | null | undefined;
  onChange: (next: T) => void;
  disabled?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();

  return (
    <View
      style={[
        styles.segmentedContainer,
        {
          height: compact ? 32 : 38,
          backgroundColor: theme.tokens.colors.subtle,
          borderColor: theme.tokens.colors.border,
          borderRadius: theme.tokens.radii.md,
          opacity: disabled ? 0.55 : 1,
        },
        style,
      ]}
    >
      {options.map((opt) => {
        const active = value === opt.value;
        const activeBg =
          opt.tone === 'success'
            ? theme.tokens.colors.success.soft
            : opt.tone === 'danger'
              ? theme.tokens.colors.danger.soft
              : opt.tone === 'warning'
                ? theme.tokens.colors.warning.soft
                : opt.tone === 'info'
                  ? theme.tokens.colors.info.soft
                  : opt.tone === 'neutral'
                    ? theme.tokens.colors.background
                    : theme.tokens.colors.accent.soft;
        const activeFg =
          opt.tone === 'success'
            ? theme.tokens.colors.success.text
            : opt.tone === 'danger'
              ? theme.tokens.colors.danger.text
              : opt.tone === 'warning'
                ? theme.tokens.colors.warning.text
                : opt.tone === 'info'
                  ? theme.tokens.colors.info.text
                  : opt.tone === 'neutral'
                    ? theme.tokens.colors.textPrimary
                    : theme.tokens.colors.accent.text;

        return (
          <Pressable
            key={opt.value}
            accessibilityRole="button"
            accessibilityLabel={opt.accessibilityLabel ?? opt.label}
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            onPress={() => {
              hapticSelection();
              onChange(opt.value);
            }}
            style={[
              styles.segmentedItem,
              {
                borderRadius: theme.tokens.radii.sm,
                backgroundColor: active ? activeBg : 'transparent',
                borderColor: active ? activeFg : 'transparent',
                borderWidth: active ? 1 : 0,
              },
            ]}
          >
            <Text
              variant="caption"
              style={{
                color: active ? activeFg : theme.tokens.colors.textSecondary,
                fontFamily: theme.tokens.typography.bodyStrong.fontFamily,
                fontWeight: active ? '600' : '500',
              }}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  segmentedContainer: {
    flexDirection: 'row',
    padding: 2,
    borderWidth: 1,
    gap: 2,
  },
  segmentedItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
});
