import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { parseSalesFilters, querySalesWorkspace } from '@/lib/workspace/sales';
import { loadWorkspaceClockContext, resolveWorkspaceCanteen } from '@/lib/workspace/server-time';

export async function GET(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/sales');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const [{ canteens, selectedCanteen }, clock] = await Promise.all([
      resolveWorkspaceCanteen(auth.supabase, url.searchParams.get('canteenId')),
      loadWorkspaceClockContext(auth.supabase),
    ]);

    if (!selectedCanteen) {
      return NextResponse.json({ error: 'No canteens available' }, { status: 404 });
    }

    const filters = parseSalesFilters(url.searchParams, clock);
    const payload = await querySalesWorkspace(
      auth.supabase,
      selectedCanteen,
      canteens,
      filters,
      clock,
    );
    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed loading sales workspace' },
      { status: 500 },
    );
  }
}
