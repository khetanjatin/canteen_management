import { NextResponse } from 'next/server';
import { MarkRunAllPaidSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid payroll run id' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = MarkRunAllPaidSchema.safeParse(rawBody ?? {});
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid paid_on input' },
      { status: 400 },
    );
  }

  const { data, error } = await auth.supabase.rpc('mark_run_all_paid', {
    p_run_id: id,
    p_paid_on: parsed.data.paid_on ?? undefined,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ details: data });
}
