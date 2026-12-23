import { AuditPanel } from '@/components/audit/audit-panel';
import { queryAuditLogs } from '@/lib/audit/server';
import { requireSessionProfile } from '@/lib/auth/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireSessionProfile(['super_admin'], '/audit');
  const rawParams = await searchParams;
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(rawParams)) {
    if (typeof value === 'string') {
      urlParams.set(key, value);
    }
  }

  const supabase = await createSupabaseServerClient();
  const initialData = await queryAuditLogs(supabase, urlParams);

  return <AuditPanel initialData={initialData} />;
}
