import type { ReactNode } from 'react';
import { AuthProvider } from '@/components/auth/auth-provider';
import { AppShell } from '@/components/layout/app-shell';
import { ToastProvider } from '@/components/ui/toast';
import { requireSessionProfile } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const profile = await requireSessionProfile(WEB_PORTAL_ROLES, '/');

  return (
    <ToastProvider>
      <AuthProvider initialProfile={profile}>
        <AppShell>{children}</AppShell>
      </AuthProvider>
    </ToastProvider>
  );
}
