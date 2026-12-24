import { SettingsPanel } from '@/components/settings/settings-panel';
import { requireSessionProfile } from '@/lib/auth/server';
import { loadSettingsData } from '@/lib/settings/server';
import { createServerDbClient } from '@/lib/db/server';

export default async function SettingsPage() {
  await requireSessionProfile(['super_admin'], '/settings');
  const db = await createServerDbClient();
  const initialData = await loadSettingsData(db);

  return <SettingsPanel initialData={initialData} />;
}
