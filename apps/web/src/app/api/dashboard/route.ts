import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { loadHomeDashboardData } from '@/lib/dashboard/home';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET() {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const data = await loadHomeDashboardData(auth.supabase);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load dashboard metrics' },
      { status: 500 },
    );
  }
}
