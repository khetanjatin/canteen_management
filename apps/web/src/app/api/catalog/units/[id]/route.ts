import { NextResponse } from 'next/server';
import { UpsertUnitSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(['super_admin'], '/catalog');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid unit ID' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertUnitSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid unit input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const { name, abbreviation, description, is_active } = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_unit', {
    p_id: id,
    p_name: name,
    p_abbreviation: abbreviation,
    p_description: description ?? undefined,
    p_is_active: is_active,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ item: data });
}
