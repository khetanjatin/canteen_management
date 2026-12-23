import { NextResponse } from 'next/server';
import { UpsertCategorySchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(['super_admin'], '/catalog');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid category ID' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertCategorySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid category input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const { name, description, stock_mode, is_active } = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_category', {
    p_id: id,
    p_name: name,
    p_description: description ?? undefined,
    p_stock_mode: stock_mode,
    p_is_active: is_active,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ item: data });
}
