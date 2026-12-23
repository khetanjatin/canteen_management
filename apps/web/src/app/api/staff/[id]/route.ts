import { NextResponse } from 'next/server';
import { UpsertStaffSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid staff ID' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertStaffSchema.safeParse({
    ...(rawBody && typeof rawBody === 'object' ? rawBody : {}),
    id,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid staff update input' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_staff', {
    p_id: id,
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

  return NextResponse.json({ staff: data });
}
