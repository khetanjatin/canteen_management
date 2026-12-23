import { NextResponse } from 'next/server';
import { UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid payroll run id' }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc('finalize_payroll_run', { p_run_id: id });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const { data: details, error: detErr } = await auth.supabase.rpc('get_payroll_run_details', {
    p_run_id: id,
  });
  if (detErr) {
    return NextResponse.json({ error: detErr.message }, { status: 400 });
  }

  return NextResponse.json({ finalizeResult: data, details });
}
