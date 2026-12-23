import { SettingsPanel } from '@/components/settings/settings-panel';
import { requireSessionProfile } from '@/lib/auth/server';
import { loadSettingsData } from '@/lib/settings/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function SettingsPage() {
  await requireSessionProfile(['super_admin'], '/settings');
  const supabase = await createSupabaseServerClient();
  const initialData = await loadSettingsData(supabase);

  return <SettingsPanel initialData={initialData} />;
}
