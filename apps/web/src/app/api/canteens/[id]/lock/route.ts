import { NextResponse } from 'next/server';
import { z } from 'zod';
import { UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

const LockBodySchema = z.object({
  reason: z.string().trim().min(1, 'Lock reason is required').max(300),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/canteens');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid canteen ID' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = LockBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Lock reason is required' },
      { status: 400 },
    );
  }

  const { data, error } = await auth.supabase.rpc('lock_canteen', {
    p_id: id,
    p_reason: parsed.data.reason,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ item: data });
}
