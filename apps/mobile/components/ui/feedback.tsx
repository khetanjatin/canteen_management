import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  FadeInUp,
  FadeOutUp,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { AlertCircle, CheckCircle2, Inbox, Info, Lock } from 'lucide-react-native';
import { hapticError, hapticSuccess } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';
import { Button } from './buttons';
import { Card } from './layout';
import { Text } from './text';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'locked';

export function Badge({
  label,
  tone = 'neutral',
  style,
}: {
  label: string;
  tone?: BadgeTone;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();

  const colors =
    tone === 'accent'
      ? theme.tokens.colors.accent
      : tone === 'success'
        ? theme.tokens.colors.success
        : tone === 'warning'
          ? theme.tokens.colors.warning
          : tone === 'danger'
            ? theme.tokens.colors.danger
            : tone === 'info'
              ? theme.tokens.colors.info
              : tone === 'locked'
                ? theme.tokens.colors.locked
                : {
                    soft: theme.tokens.colors.subtle,
                    text: theme.tokens.colors.textSecondary,
                  };

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: colors.soft,
          borderRadius: theme.tokens.radii.full,
        },
        style,
      ]}
    >
      <Text variant="caption" style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const theme = useAppTheme();
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || '?';

  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: theme.tokens.radii.full,
          backgroundColor: theme.tokens.colors.accent.soft,
          borderColor: '#CCFBF1',
        },
      ]}
    >
      <Text variant={size >= 40 ? 'bodyStrong' : 'caption'} tone="accent" numberOfLines={1}>
        {initials}
      </Text>
    </View>
  );
}

export function LockBanner({
  title = 'Canteen locked',
  reason,
}: {
  title?: string;
  reason?: string | null;
}) {
  const theme = useAppTheme();
  return (
    <View
      accessibilityRole="text"
      style={[
        styles.lockBanner,
        {
          backgroundColor: theme.tokens.colors.locked.soft,
          borderColor: '#FDE68A',
          borderRadius: theme.tokens.radii.md,
        },
      ]}
    >
      <Lock size={16} color={theme.tokens.colors.locked.text} style={{ marginTop: 2 }} />
      <View style={styles.flex}>
        <Text variant="bodyStrong" tone="locked">
          {title}
        </Text>
        <Text variant="small" tone="locked">
          {reason ? `Reason: ${reason}` : 'Daily operations are locked for this canteen.'}
        </Text>
      </View>
    </View>
  );
}

export function Skeleton({
  width = '100%',
  height = 14,
  radius = 6,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useAppTheme();
  const opacity = useSharedValue(0.5);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(withTiming(0.95, { duration: 750 }), withTiming(0.45, { duration: 750 })),
      -1,
      false,
    );
  }, [opacity]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: theme.tokens.colors.subtle,
        },
        animStyle,
        style,
      ]}
    />
  );
}

export function SkeletonCardList({ count = 4 }: { count?: number }) {
  return (
    <View style={{ gap: 12 }}>
      {Array.from({ length: count }).map((_, idx) => (
        <Card key={idx}>
          <Skeleton width="45%" height={16} />
          <Skeleton width="80%" height={12} />
          <Skeleton width="30%" height={12} />
        </Card>
      ))}
    </View>
  );
}

export function EmptyState({
  title,
  message,
  icon,
  actionTitle,
  onAction,
}: {
  title: string;
  message?: string;
  icon?: ReactNode;
  actionTitle?: string;
  onAction?: () => void;
}) {
  const theme = useAppTheme();
  return (
    <Card style={styles.stateCard}>
      <View
        style={[
          styles.stateIconWrap,
          { backgroundColor: theme.tokens.colors.subtle, borderRadius: theme.tokens.radii.full },
        ]}
      >
        {icon ?? <Inbox size={20} color={theme.tokens.colors.textSecondary} />}
      </View>
      <Text variant="bodyStrong" align="center">
        {title}
      </Text>
      {message ? (
        <Text variant="small" tone="secondary" align="center">
          {message}
        </Text>
      ) : null}
      {actionTitle && onAction ? (
        <Button
          title={actionTitle}
          variant="secondary"
          onPress={onAction}
          style={{ marginTop: 4 }}
        />
      ) : null}
    </Card>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  const theme = useAppTheme();
  return (
    <View
      style={[
        styles.errorBox,
        {
          backgroundColor: theme.tokens.colors.danger.soft,
          borderColor: '#FECACA',
          borderRadius: theme.tokens.radii.lg,
        },
      ]}
    >
      <AlertCircle size={18} color={theme.tokens.colors.danger.text} style={{ marginTop: 2 }} />
      <View style={[styles.flex, { gap: 4 }]}>
        <Text variant="bodyStrong" tone="danger">
          {title}
        </Text>
        <Text variant="small" tone="danger">
          {message}
        </Text>
        {onRetry ? (
          <View style={{ alignSelf: 'flex-start', marginTop: 6 }}>
            <Button title="Retry" variant="secondary" onPress={onRetry} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

interface ToastState {
  id: number;
  title: string;
  description?: string;
  tone: 'success' | 'error' | 'info';
}

interface ToastContextValue {
  show: (title: string, description?: string, tone?: ToastState['tone']) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const theme = useAppTheme();
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (title: string, description?: string, tone: ToastState['tone'] = 'info') => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (tone === 'success') hapticSuccess();
      else if (tone === 'error') hapticError();
      setToast({ id: Date.now(), title, description, tone });
      timerRef.current = setTimeout(() => setToast(null), tone === 'error' ? 4200 : 2800);
    },
    [],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      show,
      success: (t, d) => show(t, d, 'success'),
      error: (t, d) => show(t, d, 'error'),
      info: (t, d) => show(t, d, 'info'),
    }),
    [show],
  );

  const palette =
    toast?.tone === 'success'
      ? theme.tokens.colors.success
      : toast?.tone === 'error'
        ? theme.tokens.colors.danger
        : theme.tokens.colors.info;

  return (
    <ToastContext.Provider value={value}>
      <View style={styles.flex}>
        {children}
        {toast ? (
          <Animated.View
            key={toast.id}
            entering={FadeInUp.duration(180)}
            exiting={FadeOutUp.duration(150)}
            pointerEvents="none"
            style={styles.toastHost}
          >
            <View
              style={[
                styles.toastCard,
                {
                  backgroundColor: theme.tokens.colors.background,
                  borderColor: theme.tokens.colors.border,
                  borderRadius: theme.tokens.radii.lg,
                  ...theme.tokens.shadows.raised,
                },
              ]}
            >
              {toast.tone === 'success' ? (
                <CheckCircle2 size={18} color={palette.text} />
              ) : toast.tone === 'error' ? (
                <AlertCircle size={18} color={palette.text} />
              ) : (
                <Info size={18} color={palette.text} />
              )}
              <View style={styles.flex}>
                <Text variant="bodyStrong">{toast.title}</Text>
                {toast.description ? (
                  <Text variant="small" tone="secondary">
                    {toast.description}
                  </Text>
                ) : null}
              </View>
            </View>
          </Animated.View>
        ) : null}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      show: () => undefined,
      success: () => undefined,
      error: () => undefined,
      info: () => undefined,
    };
  }
  return ctx;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  avatar: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  stateCard: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  stateIconWrap: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 1,
    padding: 14,
  },
  toastHost: {
    position: 'absolute',
    top: 52,
    left: 16,
    right: 16,
    zIndex: 999,
  },
  toastCard: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
