import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { Avatar, IconButton, Text } from '@/components/ui';
import { hapticLight } from '@/lib/haptics';
import { useAppTheme } from '@/lib/theme';
import { useAuth } from '@/providers/auth-provider';

export function AccountHeaderButton({ group }: { group: 'manager' | 'admin' }) {
  const router = useRouter();
  const { profile } = useAuth();
  const target = group === 'manager' ? '/(manager)/account' : '/(admin)/account';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Account and settings"
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      onPress={() => {
        hapticLight();
        router.push(target);
      }}
      style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
    >
      <Avatar name={profile?.name ?? profile?.username ?? 'U'} size={34} />
    </Pressable>
  );
}

export function TabHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  const theme = useAppTheme();

  return (
    <View
      style={[
        styles.tabBar,
        {
          backgroundColor: theme.tokens.colors.background,
          borderBottomColor: theme.tokens.colors.border,
        },
      ]}
    >
      <View style={styles.backTitleWrap}>
        <Text variant="title" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

export function BackHeader({
  title,
  subtitle,
  right,
  onBack,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onBack?: () => void;
}) {
  const router = useRouter();
  const theme = useAppTheme();

  return (
    <View
      style={[
        styles.backBar,
        {
          backgroundColor: theme.tokens.colors.background,
          borderBottomColor: theme.tokens.colors.border,
        },
      ]}
    >
      <IconButton
        accessibilityLabel="Go back"
        onPress={() => (onBack ? onBack() : router.back())}
        icon={<ChevronLeft size={20} color={theme.tokens.colors.textPrimary} />}
      />
      <View style={styles.backTitleWrap}>
        <Text variant="title" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  backBar: {
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backTitleWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
