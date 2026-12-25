import { useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { Minus, Plus, Search, X } from 'lucide-react-native';
import { formatDisplayDate } from '@gla-canteen/shared/design/tokens';
import { hapticLight, hapticSelection } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';
import { useInBottomSheet } from './sheet-context';
import { Text } from './text';

export function Input({
  label,
  error,
  hint,
  style,
  containerStyle,
  ...props
}: TextInputProps & {
  label?: string;
  error?: string | null;
  hint?: string;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  const inSheet = useInBottomSheet();
  const [focused, setFocused] = useState(false);
  const FieldInput = inSheet && Platform.OS !== 'web' ? BottomSheetTextInput : TextInput;

  return (
    <View style={[styles.fieldGroup, containerStyle]}>
      {label ? (
        <Text variant="small" tone="secondary" style={styles.label}>
          {label}
        </Text>
      ) : null}
      <FieldInput
        maxFontSizeMultiplier={1.3}
        placeholderTextColor={theme.tokens.colors.textMuted}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[
          styles.input,
          {
            backgroundColor:
              props.editable === false
                ? theme.tokens.colors.surface
                : theme.tokens.colors.background,
            borderColor: error
              ? theme.tokens.colors.danger.solid
              : focused
                ? theme.tokens.colors.accent.solid
                : theme.tokens.colors.border,
            borderRadius: theme.tokens.radii.md,
            color: theme.tokens.colors.textPrimary,
            fontFamily: theme.tokens.typography.body.fontFamily,
          },
          style,
        ]}
      />
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="secondary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function SearchBar({
  value,
  onChangeText,
  onFocus,
  onBlur,
  placeholder = 'Search...',
  style,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  const inSheet = useInBottomSheet();
  const [focused, setFocused] = useState(false);
  const FieldInput = inSheet && Platform.OS !== 'web' ? BottomSheetTextInput : TextInput;

  return (
    <View
      style={[
        styles.searchWrap,
        {
          backgroundColor: theme.tokens.colors.surface,
          borderColor: focused ? theme.tokens.colors.accent.solid : theme.tokens.colors.border,
          borderRadius: theme.tokens.radii.md,
        },
        style,
      ]}
    >
      <Search size={16} color={theme.tokens.colors.textMuted} />
      <FieldInput
        maxFontSizeMultiplier={1.3}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.tokens.colors.textMuted}
        accessibilityLabel={placeholder}
        onFocus={() => {
          setFocused(true);
          onFocus?.();
        }}
        onBlur={() => {
          setFocused(false);
          onBlur?.();
        }}
        style={[
          styles.searchInput,
          {
            color: theme.tokens.colors.textPrimary,
            fontFamily: theme.tokens.typography.body.fontFamily,
          },
        ]}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          onPress={() => {
            hapticLight();
            onChangeText('');
          }}
        >
          <X size={16} color={theme.tokens.colors.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

function sanitizeNumericInput(raw: string, allowNegative: boolean): string {
  let out = '';
  let hasDot = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '-' && allowNegative && out.length === 0) {
      out += ch;
    } else if (ch === '.' && !hasDot) {
      hasDot = true;
      out += ch;
    } else if (ch !== undefined && ch >= '0' && ch <= '9') {
      out += ch;
    }
  }
  return out;
}

export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max,
  disabled = false,
  unit,
  allowNegative = false,
  label,
}: {
  value: number;
  onChange: (next: number) => void;
  step?: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  unit?: string;
  allowNegative?: boolean;
  label?: string;
}) {
  const theme = useAppTheme();
  const inSheet = useInBottomSheet();
  const FieldInput = inSheet && Platform.OS !== 'web' ? BottomSheetTextInput : TextInput;
  const effectiveMin = allowNegative ? -99999 : min;
  const canDec = !disabled && value - step >= effectiveMin - 1e-9;
  const canInc = !disabled && (max === undefined || value + step <= max + 1e-9);

  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(String(value));

  const round = (n: number) => Math.round(n * 1000) / 1000;
  const clamp = (n: number) => {
    const lower = Math.max(effectiveMin, n);
    return round(max !== undefined ? Math.min(max, lower) : lower);
  };

  function handleStep(nextRaw: number) {
    hapticLight();
    const next = round(nextRaw);
    setDraft(String(next));
    onChange(next);
  }

  function handleChangeText(text: string) {
    const clean = sanitizeNumericInput(text, allowNegative);
    setDraft(clean);
    if (clean === '' || clean === '-' || clean === '.' || clean === '-.') {
      return;
    }
    const parsed = Number(clean);
    if (Number.isFinite(parsed) && parsed >= effectiveMin && (max === undefined || parsed <= max)) {
      onChange(round(parsed));
    }
  }

  function handleBlur() {
    setFocused(false);
    const parsed = Number(draft);
    if (
      draft === '' ||
      draft === '-' ||
      draft === '.' ||
      draft === '-.' ||
      !Number.isFinite(parsed)
    ) {
      setDraft(String(value));
      return;
    }
    const next = clamp(parsed);
    setDraft(String(next));
    if (next !== value) {
      onChange(next);
    }
  }

  return (
    <View style={styles.stepperRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ? `Decrease ${label}` : 'Decrease quantity'}
        disabled={!canDec}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 4 }}
        onPress={() => handleStep(value - step)}
        style={({ pressed }) => [
          styles.stepBtn,
          {
            backgroundColor: theme.tokens.colors.surface,
            borderColor: theme.tokens.colors.border,
            borderRadius: theme.tokens.radii.md,
            opacity: !canDec ? 0.35 : pressed ? 0.75 : 1,
          },
        ]}
      >
        <Minus size={15} color={theme.tokens.colors.textPrimary} />
      </Pressable>

      <FieldInput
        accessibilityLabel={label ? `${label} quantity` : 'Quantity'}
        editable={!disabled}
        multiline={false}
        numberOfLines={1}
        selectTextOnFocus
        maxFontSizeMultiplier={1.3}
        keyboardType={allowNegative ? 'numbers-and-punctuation' : 'decimal-pad'}
        value={focused ? draft : String(value)}
        onFocus={() => {
          setFocused(true);
          setDraft(String(value));
        }}
        onChangeText={handleChangeText}
        onBlur={handleBlur}
        style={[
          styles.stepInput,
          {
            backgroundColor: theme.tokens.colors.background,
            borderColor: focused ? theme.tokens.colors.accent.solid : theme.tokens.colors.border,
            borderRadius: theme.tokens.radii.md,
            color: value < 0 ? theme.tokens.colors.danger.text : theme.tokens.colors.textPrimary,
            fontFamily: theme.tokens.typography.bodyStrong.fontFamily,
            fontWeight: theme.tokens.typography.bodyStrong.fontWeight,
            opacity: disabled ? 0.55 : 1,
          },
        ]}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ? `Increase ${label}` : 'Increase quantity'}
        disabled={!canInc}
        hitSlop={{ top: 6, bottom: 6, left: 4, right: 6 }}
        onPress={() => handleStep(value + step)}
        style={({ pressed }) => [
          styles.stepBtn,
          {
            backgroundColor: theme.tokens.colors.surface,
            borderColor: theme.tokens.colors.border,
            borderRadius: theme.tokens.radii.md,
            opacity: !canInc ? 0.35 : pressed ? 0.75 : 1,
          },
        ]}
      >
        <Plus size={15} color={theme.tokens.colors.textPrimary} />
      </Pressable>

      {unit ? (
        <Text variant="small" tone="muted" numberOfLines={1}>
          {unit}
        </Text>
      ) : null}
    </View>
  );
}

export interface DatePillItem {
  date: string;
  label?: string;
}

export function DatePillStrip({
  dates,
  selectedDate,
  todayDate,
  onSelectDate,
}: {
  dates: readonly (string | DatePillItem)[];
  selectedDate: string;
  todayDate?: string;
  onSelectDate: (date: string) => void;
}) {
  const theme = useAppTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.dateStrip}
    >
      {dates.map((entry) => {
        const iso = typeof entry === 'string' ? entry : entry.date;
        const customLabel = typeof entry === 'string' ? undefined : entry.label;
        const isToday = todayDate ? iso === todayDate : false;
        const active = iso === selectedDate;
        const text =
          customLabel ??
          (isToday
            ? `Today · ${formatDisplayDate(iso).slice(0, 6)}`
            : formatDisplayDate(iso).slice(0, 6));

        return (
          <Pressable
            key={iso}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={formatDisplayDate(iso)}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            onPress={() => {
              hapticSelection();
              onSelectDate(iso);
            }}
            style={[
              styles.datePill,
              {
                backgroundColor: active
                  ? theme.tokens.colors.accent.solid
                  : theme.tokens.colors.surface,
                borderColor: active ? theme.tokens.colors.accent.solid : theme.tokens.colors.border,
                borderRadius: theme.tokens.radii.full,
              },
            ]}
          >
            <Text
              variant="small"
              tabular
              style={{
                color: active
                  ? theme.tokens.colors.accent.onSolid
                  : theme.tokens.colors.textSecondary,
                fontWeight: active ? '600' : '500',
              }}
              numberOfLines={1}
            >
              {text}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontWeight: '500',
  },
  input: {
    height: 40,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  searchWrap: {
    height: 42,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchInput: {
    flex: 1,
    height: '100%',
    fontSize: 14,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBtn: {
    width: 38,
    height: 40,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepInput: {
    minWidth: 72,
    maxWidth: 108,
    height: 40,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 0,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  dateStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  datePill: {
    height: 32,
    paddingHorizontal: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
