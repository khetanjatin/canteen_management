import { NextResponse } from 'next/server';
import { MarkPayslipPaidRpcSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid payslip id' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => ({}));
  const parsed = MarkPayslipPaidRpcSchema.safeParse({
    p_payslip_id: id,
    p_paid_on: rawBody?.paid_on ?? rawBody?.p_paid_on ?? null,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid paid_on date' },
      { status: 400 },
    );
  }

  const { data, error } = await auth.supabase.rpc('mark_payslip_paid', {
    p_payslip_id: parsed.data.p_payslip_id,
    p_paid_on: parsed.data.p_paid_on ?? undefined,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const payslipRow = data as { run_id?: string } | null;
  let details = null;
  if (payslipRow?.run_id) {
    const detRes = await auth.supabase.rpc('get_payroll_run_details', {
      p_run_id: payslipRow.run_id,
    });
    details = detRes.data ?? null;
  }

  return NextResponse.json({ payslip: data, details });
}
