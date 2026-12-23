import { NextResponse } from 'next/server';
import { UpdateUserProfileSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(['super_admin'], '/users');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpdateUserProfileSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid user update input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const { name, role, canteen_id, is_active } = parsed.data;
  const { data, error } = await auth.supabase.rpc('update_user_profile', {
    p_user_id: id,
    p_name: name,
    p_role: role,
    p_canteen_id: canteen_id ?? undefined,
    p_is_active: is_active,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ user: data });
}
