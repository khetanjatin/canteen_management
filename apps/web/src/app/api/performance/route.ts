import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { loadPerformanceModuleData } from '@/lib/performance/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/performance');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const data = await loadPerformanceModuleData(auth.supabase, url.searchParams);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load performance dashboard' },
      { status: 500 },
    );
  }
}
