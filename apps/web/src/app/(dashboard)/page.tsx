import { HomeDashboard } from '@/components/dashboard/home-dashboard';
import { requireSessionProfile } from '@/lib/auth/server';
import { loadHomeDashboardData } from '@/lib/dashboard/home';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function OverviewPage() {
  await requireSessionProfile(WEB_PORTAL_ROLES, '/');
  const supabase = await createSupabaseServerClient();
  const initialData = await loadHomeDashboardData(supabase);

  return <HomeDashboard initialData={initialData} />;
}
