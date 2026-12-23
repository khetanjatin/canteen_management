import { PerformancePanel } from '@/components/performance/performance-panel';
import { requireSessionProfile } from '@/lib/auth/server';
import { loadPerformanceModuleData } from '@/lib/performance/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function AlertsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireSessionProfile(WEB_PORTAL_ROLES, '/alerts');
  const rawParams = await searchParams;
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(rawParams)) {
    if (typeof value === 'string') {
      urlParams.set(key, value);
    }
  }
  urlParams.set('tab', 'alerts');

  const supabase = await createSupabaseServerClient();
  const initialData = await loadPerformanceModuleData(supabase, urlParams);

  return <PerformancePanel initialData={initialData} basePathRoute="/alerts" alertsOnly />;
}
