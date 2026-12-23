import { NextResponse } from 'next/server';
import { ResolveAlertSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/alerts');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid alert id' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = ResolveAlertSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid resolution note' },
      { status: 400 },
    );
  }

  const { data, error } = await auth.supabase.rpc('resolve_alert', {
    p_alert_id: id,
    p_note: parsed.data.note ?? undefined,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ alert: data });
}
