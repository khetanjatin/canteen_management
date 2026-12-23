import { NextResponse } from 'next/server';
import { UpsertHolidaySchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertHolidaySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid holiday input' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_holiday', {
    p_holiday_date: d.holiday_date,
    p_name: d.name,
    p_canteen_id: d.canteen_id ?? undefined,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ holiday: data }, { status: 201 });
}
