import { NextResponse } from 'next/server';
import { SavePayslipLineSchema, UuidSchema } from '@gla-canteen/shared';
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

  const rawBody = await request.json().catch(() => null);
  const parsed = SavePayslipLineSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid payslip line input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('save_payslip_line', {
    p_payslip_id: id,
    p_kind: d.kind,
    p_label: d.label,
    p_amount: d.amount,
    p_line_id: d.line_id ?? undefined,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ details: data });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid payslip id' }, { status: 400 });
  }

  const url = new URL(request.url);
  const lineId = url.searchParams.get('lineId') ?? '';
  if (!UuidSchema.safeParse(lineId).success) {
    return NextResponse.json({ error: 'Invalid payslip lineId' }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc('delete_payslip_line', { p_line_id: lineId });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ details: data });
}
