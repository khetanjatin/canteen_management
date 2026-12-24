import { AuditPanel } from '@/components/audit/audit-panel';
import { queryAuditLogs } from '@/lib/audit/server';
import { requireSessionProfile } from '@/lib/auth/server';
import { createServerDbClient } from '@/lib/db/server';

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

  const db = await createServerDbClient();
  const initialData = await queryAuditLogs(db, urlParams);

  return <AuditPanel initialData={initialData} />;
}
