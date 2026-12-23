import { NextResponse } from 'next/server';
import { UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/canteens');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid canteen ID' }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc('get_canteen_lock_history', {
    p_canteen_id: id,
    p_limit: 50,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ history: Array.isArray(data) ? data : [] });
}
