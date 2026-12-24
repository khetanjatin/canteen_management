import { UsersPanel } from '@/components/users/users-panel';
import { requireSessionProfile } from '@/lib/auth/server';
import { parseUserFilters, queryUsers } from '@/lib/master-data/users';
import { createServerDbClient } from '@/lib/db/server';

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireSessionProfile(['super_admin'], '/users');
  const rawParams = await searchParams;
  const urlParams = new URLSearchParams();
  for (const [key, value] of Object.entries(rawParams)) {
    if (typeof value === 'string') {
      urlParams.set(key, value);
    }
  }

  const db = await createServerDbClient();
  const initialData = await queryUsers(db, parseUserFilters(urlParams));

  return <UsersPanel initialData={initialData} />;
}
