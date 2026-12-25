import { Redirect, Tabs } from 'expo-router';
import { Boxes, Building2, ReceiptIndianRupee, Truck } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getHomeHrefForRole } from '@/lib/routing';
import { useAppTheme } from '@/lib/theme';
import { AdminCanteenProvider } from '@/providers/admin-canteen-provider';
import { useAuth } from '@/providers/auth-provider';

export default function ManagerGroupLayout() {
  const { status, profile } = useAuth();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 10);
  const isAllCanteenManager = profile?.role === 'manager' && !profile.canteen_id;

  if (status === 'authenticated' && profile && profile.role !== 'manager') {
    return <Redirect href={getHomeHrefForRole(profile.role)} />;
  }

  return (
    <AdminCanteenProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: isAllCanteenManager
            ? { display: 'none' }
            : {
                backgroundColor: theme.tokens.colors.background,
                borderTopColor: theme.tokens.colors.border,
                borderTopWidth: theme.tokens.borderWidth,
                height: 62 + bottomPad,
                paddingTop: 6,
                paddingBottom: bottomPad,
                paddingHorizontal: 4,
              },
          tabBarItemStyle: {
            paddingVertical: 2,
            justifyContent: 'center',
          },
          tabBarIconStyle: {
            height: 24,
            marginBottom: 2,
          },
          tabBarLabelStyle: {
            fontFamily: theme.tokens.typography.caption.fontFamily,
            fontSize: 11,
            fontWeight: '500',
            lineHeight: 14,
            marginBottom: 2,
          },
          tabBarActiveTintColor: theme.tokens.colors.accent.solid,
          tabBarInactiveTintColor: theme.tokens.colors.textSecondary,
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Canteens',
            tabBarLabel: 'Canteens',
            href: isAllCanteenManager ? undefined : null,
            tabBarIcon: ({ color }) => <Building2 size={21} color={color} />,
          }}
        />
        <Tabs.Screen name="attendance" options={{ href: null }} />
        <Tabs.Screen
          name="sales"
          options={{
            title: 'Daily Sales',
            tabBarLabel: 'Sales',
            href: isAllCanteenManager ? null : undefined,
            tabBarIcon: ({ color }) => <ReceiptIndianRupee size={21} color={color} />,
          }}
        />
        <Tabs.Screen
          name="stock"
          options={{
            title: 'Stock & History',
            tabBarLabel: 'Stock',
            href: isAllCanteenManager ? null : undefined,
            tabBarIcon: ({ color }) => <Boxes size={21} color={color} />,
          }}
        />
        <Tabs.Screen
          name="supplies"
          options={{
            title: 'Supplies',
            tabBarLabel: 'Supplies',
            href: isAllCanteenManager ? null : undefined,
            tabBarIcon: ({ color }) => <Truck size={21} color={color} />,
          }}
        />
        <Tabs.Screen name="canteen" options={{ href: null }} />
        <Tabs.Screen name="account" options={{ href: null }} />
      </Tabs>
    </AdminCanteenProvider>
  );
}
