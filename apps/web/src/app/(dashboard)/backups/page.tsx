import { BackupsPanel } from '@/components/backups/backups-panel';
import { requireSessionProfile } from '@/lib/auth/server';
import { loadBackupsDashboardData } from '@/lib/backups/server';
import { createServerDbClient } from '@/lib/db/server';

export default async function BackupsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireSessionProfile(['super_admin'], '/backups');
  const rawParams = await searchParams;
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(rawParams)) {
    if (typeof value === 'string') {
      urlParams.set(key, value);
    }
  }

  const db = await createServerDbClient();
  const initialData = await loadBackupsDashboardData(db, urlParams);

  return <BackupsPanel initialData={initialData} />;
}
