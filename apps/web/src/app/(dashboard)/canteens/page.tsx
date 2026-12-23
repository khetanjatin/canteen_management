import { CanteensPanel } from '@/components/canteens/canteens-panel';
import { requireSessionProfile } from '@/lib/auth/server';
import { parseCanteenFilters, queryCanteens } from '@/lib/master-data/canteens';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function CanteensPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireSessionProfile(WEB_PORTAL_ROLES, '/canteens');
  const rawParams = await searchParams;
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(rawParams)) {
    if (typeof value === 'string') {
      urlParams.set(key, value);
    }
  }

  const supabase = await createSupabaseServerClient();
  const initialData = await queryCanteens(supabase, parseCanteenFilters(urlParams));

  return <CanteensPanel initialData={initialData} />;
}
