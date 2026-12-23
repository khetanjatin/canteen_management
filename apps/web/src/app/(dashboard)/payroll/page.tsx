import { PayrollPanel } from '@/components/payroll/payroll-panel';
import { requireSessionProfile } from '@/lib/auth/server';
import { loadPayrollModuleData } from '@/lib/payroll/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function PayrollPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireSessionProfile(WEB_PORTAL_ROLES, '/payroll');
  const rawParams = await searchParams;
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(rawParams)) {
    if (typeof value === 'string') {
      urlParams.set(key, value);
    }
  }

  const supabase = await createSupabaseServerClient();
  const initialData = await loadPayrollModuleData(supabase, urlParams);

  return <PayrollPanel initialData={initialData} />;
}
