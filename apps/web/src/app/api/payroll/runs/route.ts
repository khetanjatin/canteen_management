import { NextResponse } from 'next/server';
import { GeneratePayrollRunRpcSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = GeneratePayrollRunRpcSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid payroll run parameters',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('generate_payroll_run', {
    p_month: d.p_month,
    p_canteen_id: d.p_canteen_id ?? undefined,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const runPayload = data as { id?: string } | null;
  if (!runPayload?.id) {
    return NextResponse.json({ run: data });
  }

  const { data: details, error: detErr } = await auth.supabase.rpc('get_payroll_run_details', {
    p_run_id: runPayload.id,
  });
  if (detErr) {
    return NextResponse.json({ error: detErr.message }, { status: 400 });
  }

  return NextResponse.json({ details }, { status: 201 });
}
