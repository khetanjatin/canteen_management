import { NextResponse } from 'next/server';
import { UpsertStaffSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';
import { loadStaffModuleData } from '@/lib/staff/server';

export async function GET(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const data = await loadStaffModuleData(auth.supabase, url.searchParams);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load staff module' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertStaffSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid staff profile input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_staff', {
    p_employee_code: d.employee_code,
    p_name: d.name,
    p_canteen_id: d.canteen_id,
    p_joined_on: d.joined_on,
    p_phone: d.phone ?? undefined,
    p_designation: d.designation ?? undefined,
    p_shift_id: d.shift_id ?? undefined,
    p_user_id: d.user_id ?? undefined,
    p_left_on: d.left_on ?? undefined,
    p_is_active: d.is_active,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ staff: data }, { status: 201 });
}
