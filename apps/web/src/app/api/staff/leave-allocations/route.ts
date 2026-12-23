import { NextResponse } from 'next/server';
import { BulkAllocateLeaveSchema, UpsertLeaveAllocationSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  if (rawBody && typeof rawBody === 'object' && 'mode' in rawBody && rawBody.mode === 'bulk') {
    const parsed = BulkAllocateLeaveSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid bulk allocation input' },
        { status: 400 },
      );
    }

    const { data, error } = await auth.supabase.rpc('bulk_allocate_leave_for_year', {
      p_year: parsed.data.year,
      p_canteen_id: parsed.data.canteen_id ?? undefined,
      p_overwrite: parsed.data.overwrite,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(data);
  }

  const parsedSingle = UpsertLeaveAllocationSchema.safeParse(rawBody);
  if (!parsedSingle.success) {
    return NextResponse.json(
      { error: parsedSingle.error.issues[0]?.message ?? 'Invalid leave allocation input' },
      { status: 400 },
    );
  }

  const d = parsedSingle.data;
  const { data, error } = await auth.supabase.rpc('upsert_leave_allocation', {
    p_staff_id: d.staff_id,
    p_leave_type_id: d.leave_type_id,
    p_year: d.year,
    p_days: d.days,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ allocation: data });
}
