import { NextResponse } from 'next/server';
import { UpdateVerificationRpcSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/sales');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid sale ID' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpdateVerificationRpcSchema.safeParse({
    p_sale_id: id,
    p_adjustment:
      rawBody && typeof rawBody === 'object' && 'p_adjustment' in rawBody
        ? rawBody.p_adjustment
        : 0,
    p_reason:
      rawBody && typeof rawBody === 'object' && 'p_reason' in rawBody ? rawBody.p_reason : null,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid verification update input' },
      { status: 400 },
    );
  }

  const { data, error } = await auth.supabase.rpc('update_verification', {
    p_sale_id: parsed.data.p_sale_id,
    p_adjustment: parsed.data.p_adjustment,
    p_reason: parsed.data.p_reason ?? undefined,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ sale: data });
}
