import { PerformancePanel } from '@/components/performance/performance-panel';
import { requireSessionProfile } from '@/lib/auth/server';
import { loadPerformanceModuleData } from '@/lib/performance/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { createServerDbClient } from '@/lib/db/server';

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

  const db = await createServerDbClient();
  const initialData = await loadPerformanceModuleData(db, urlParams);

  return <PerformancePanel initialData={initialData} basePathRoute="/alerts" alertsOnly />;
}
