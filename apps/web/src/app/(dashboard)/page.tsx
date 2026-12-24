import { HomeDashboard } from '@/components/dashboard/home-dashboard';
import { requireSessionProfile } from '@/lib/auth/server';
import { loadHomeDashboardData } from '@/lib/dashboard/home';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { createServerDbClient } from '@/lib/db/server';

export default async function OverviewPage() {
  await requireSessionProfile(WEB_PORTAL_ROLES, '/');
  const db = await createServerDbClient();
  const initialData = await loadHomeDashboardData(db);

  return <HomeDashboard initialData={initialData} />;
}
