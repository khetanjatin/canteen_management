import { NextResponse } from 'next/server';
import { UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const url = new URL(request.url);
  const canteenId = url.searchParams.get('canteenId') ?? '';
  const month = url.searchParams.get('month') ?? '';
  const staffId = url.searchParams.get('staffId');

  if (!UuidSchema.safeParse(canteenId).success) {
    return NextResponse.json({ error: 'Valid canteenId is required' }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return NextResponse.json({ error: 'Valid YYYY-MM month is required' }, { status: 400 });
  }
  if (staffId && !UuidSchema.safeParse(staffId).success) {
    return NextResponse.json({ error: 'Invalid staffId' }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc('get_attendance_audit_history', {
    p_canteen_id: canteenId,
    p_month: `${month}-01`,
    p_staff_id: staffId ?? undefined,
    p_limit: 100,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ audit: Array.isArray(data) ? data : [] });
}
