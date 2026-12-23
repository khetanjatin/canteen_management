import { NextResponse } from 'next/server';
import { UpsertShiftSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(['super_admin'], '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid shift ID' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertShiftSchema.safeParse({
    ...(rawBody && typeof rawBody === 'object' ? rawBody : {}),
    id,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid shift input' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_shift', {
    p_id: id,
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

  return NextResponse.json({ shift: data });
}
