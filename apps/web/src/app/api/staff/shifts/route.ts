import { NextResponse } from 'next/server';
import { UpsertShiftSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';

export async function POST(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertShiftSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid shift input' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_shift', {
    p_name: d.name,
    p_start_time: d.start_time,
    p_end_time: d.end_time,
    p_grace_minutes: d.grace_minutes ?? undefined,
    p_canteen_id: d.canteen_id ?? undefined,
    p_is_active: d.is_active,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ shift: data }, { status: 201 });
}
