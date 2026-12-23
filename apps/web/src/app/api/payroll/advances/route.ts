import { NextResponse } from 'next/server';
import { CreateAdvanceSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = CreateAdvanceSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid advance input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('create_advance', {
    p_staff_id: d.staff_id,
    p_amount: d.amount,
    p_given_on: d.given_on,
    p_recovery_per_month: d.recovery_per_month,
    p_note: d.note ?? undefined,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ advance: data }, { status: 201 });
}
