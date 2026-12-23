import { NextResponse } from 'next/server';
import { UpsertSalaryStructureSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid salary structure id' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertSalaryStructureSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid salary structure input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_salary_structure', {
    p_id: id,
    p_staff_id: d.staff_id,
    p_effective_from: d.effective_from,
    p_base_salary: d.base_salary,
    p_overtime_rate_hour: d.overtime_rate_hour,
    p_pf_applicable: d.pf_applicable,
    p_esi_applicable: d.esi_applicable,
    p_day_basis: d.day_basis,
    p_fixed_days: d.day_basis === 'fixed' ? (d.fixed_days ?? undefined) : undefined,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ structure: data });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid salary structure id' }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc('delete_salary_structure', { p_id: id });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ result: data });
}
