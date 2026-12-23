import { NextResponse } from 'next/server';
import { UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid payslip id' }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc('get_payslip_detail', { p_payslip_id: id });
  if (error || !data) {
    return NextResponse.json({ error: error?.message ?? 'Payslip not found' }, { status: 404 });
  }

  return NextResponse.json({ detail: data });
}
