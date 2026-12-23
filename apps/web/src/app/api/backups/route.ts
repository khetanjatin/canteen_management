import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { loadBackupsDashboardData } from '@/lib/backups/server';

export async function GET(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/backups');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const data = await loadBackupsDashboardData(auth.supabase, url.searchParams);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load backups data' },
      { status: 500 },
    );
  }
}
