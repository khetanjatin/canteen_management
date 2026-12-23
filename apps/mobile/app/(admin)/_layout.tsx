import { Redirect, Tabs } from 'expo-router';
import { Boxes, Building2, CheckCircle2, ReceiptIndianRupee, Truck } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getHomeHrefForRole } from '@/lib/routing';
import { useAppTheme } from '@/lib/theme';
import { AdminCanteenProvider } from '@/providers/admin-canteen-provider';
import { useAuth } from '@/providers/auth-provider';

export default function AdminGroupLayout() {
  const { status, profile } = useAuth();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 10);

  if (
    status === 'authenticated' &&
    profile &&
    profile.role !== 'admin' &&
    profile.role !== 'super_admin'
  ) {
    return <Redirect href={getHomeHrefForRole(profile.role)} />;
  }

  return (
    <AdminCanteenProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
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
            tabBarIcon: ({ color }) => <Building2 size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="sales"
          options={{
            title: 'Admin Sales',
            tabBarLabel: 'Sales',
            tabBarIcon: ({ color }) => <ReceiptIndianRupee size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="stock"
          options={{
            title: 'Admin Stock',
            tabBarLabel: 'Stock',
            tabBarIcon: ({ color }) => <Boxes size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="supplies"
          options={{
            title: 'Admin Supplies',
            tabBarLabel: 'Supplies',
            tabBarIcon: ({ color }) => <Truck size={20} color={color} />,
          }}
        />
        <Tabs.Screen
          name="attendance"
          options={{
            title: 'Attendance',
            tabBarLabel: 'Attend',
            tabBarIcon: ({ color }) => <CheckCircle2 size={20} color={color} />,
          }}
        />
        <Tabs.Screen name="account" options={{ href: null }} />
        <Tabs.Screen name="staff" options={{ href: null }} />
        <Tabs.Screen name="staff-detail" options={{ href: null }} />
        <Tabs.Screen name="payroll" options={{ href: null }} />
        <Tabs.Screen name="payslip-detail" options={{ href: null }} />
        <Tabs.Screen name="alerts" options={{ href: null }} />
      </Tabs>
    </AdminCanteenProvider>
  );
}
