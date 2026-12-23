import { StaffPanel } from '@/components/staff/staff-panel';
import { requireSessionProfile } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { loadStaffModuleData } from '@/lib/staff/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireSessionProfile(WEB_PORTAL_ROLES, '/staff');
  const rawParams = await searchParams;
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(rawParams)) {
    if (typeof value === 'string') {
      urlParams.set(key, value);
    }
  }

  const supabase = await createSupabaseServerClient();
  const initialData = await loadStaffModuleData(supabase, urlParams);

  return <StaffPanel initialData={initialData} />;
}
