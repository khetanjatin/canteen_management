import { NextResponse } from 'next/server';
import { ReopenPayrollRunRpcSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(['super_admin'], '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid payroll run id' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = ReopenPayrollRunRpcSchema.safeParse({
    p_run_id: id,
    p_reason: typeof rawBody?.reason === 'string' ? rawBody.reason : rawBody?.p_reason,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'A non-blank reason is required to reopen' },
      { status: 400 },
    );
  }

  const { data, error } = await auth.supabase.rpc('reopen_payroll_run', {
    p_run_id: parsed.data.p_run_id,
    p_reason: parsed.data.p_reason ?? undefined,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const { data: details, error: detErr } = await auth.supabase.rpc('get_payroll_run_details', {
    p_run_id: id,
  });
  if (detErr) {
    return NextResponse.json({ error: detErr.message }, { status: 400 });
  }

  return NextResponse.json({ reopenResult: data, details });
}
