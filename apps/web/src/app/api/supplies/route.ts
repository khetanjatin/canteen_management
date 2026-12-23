import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { loadWorkspaceClockContext, resolveWorkspaceCanteen } from '@/lib/workspace/server-time';
import { parseSuppliesFilters, querySuppliesWorkspace } from '@/lib/workspace/supplies';

export async function GET(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/supplies');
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

    const filters = parseSuppliesFilters(url.searchParams, clock, selectedCanteen.type);
    const payload = await querySuppliesWorkspace(
      auth.supabase,
      selectedCanteen,
      canteens,
      filters,
      clock,
    );
    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed loading supplies workspace' },
      { status: 500 },
    );
  }
}
