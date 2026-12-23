import { NextResponse } from 'next/server';
import { UpsertLeaveTypeSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';

export async function POST(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertLeaveTypeSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid leave type input' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_leave_type', {
    p_name: d.name,
    p_is_paid: d.is_paid,
    p_annual_quota: d.annual_quota,
    p_is_active: d.is_active,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ leave_type: data }, { status: 201 });
}
