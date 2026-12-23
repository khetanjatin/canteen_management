import { NextResponse } from 'next/server';
import { UpsertStatutoryRuleSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';

export async function POST(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/payroll');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertStatutoryRuleSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid statutory rule input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_statutory_rule', {
    p_code: d.code,
    p_employee_rate: d.employee_rate,
    p_employer_rate: d.employer_rate,
    p_wage_ceiling: d.wage_ceiling ?? undefined,
    p_effective_from: d.effective_from,
    p_id: d.id ?? undefined,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ rule: data }, { status: 201 });
}
