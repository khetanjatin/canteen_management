import { NextResponse } from 'next/server';
import { UpsertItemSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(['super_admin'], '/catalog');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid item ID' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertItemSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid item input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const { name, name_hindi, description, category_id, unit_id, mrp, is_active } = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_item', {
    p_id: id,
    p_name: name,
    p_name_hindi: name_hindi ?? undefined,
    p_description: description ?? undefined,
    p_category_id: category_id,
    p_unit_id: unit_id,
    p_mrp: mrp,
    p_is_active: is_active,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ item: data });
}
