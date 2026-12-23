import { NextResponse } from 'next/server';
import { TransferStaffSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid staff ID' }, { status: 400 });
  }

  const [{ data: transfers, error }, { data: canteens }, { data: profiles }] = await Promise.all([
    auth.supabase
      .from('staff_transfers')
      .select('*')
      .eq('staff_id', id)
      .order('effective_on', { ascending: false }),
    auth.supabase.from('canteens').select('id, name'),
    auth.supabase.from('profiles').select('id, username, name'),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const canteenMap = new Map((canteens ?? []).map((c) => [c.id, c.name]));
  const profileMap = new Map((profiles ?? []).map((p) => [p.id, `${p.name} (@${p.username})`]));

  return NextResponse.json({
    transfers: (transfers ?? []).map((t) => ({
      ...t,
      from_canteen_name: t.from_canteen_id
        ? (canteenMap.get(t.from_canteen_id) ?? t.from_canteen_id)
        : null,
      to_canteen_name: canteenMap.get(t.to_canteen_id) ?? t.to_canteen_id,
      created_by_label: t.created_by ? (profileMap.get(t.created_by) ?? t.created_by) : null,
    })),
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  const rawBody = await request.json().catch(() => null);
  const parsed = TransferStaffSchema.safeParse({
    ...(rawBody && typeof rawBody === 'object' ? rawBody : {}),
    staff_id: id,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid transfer input' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('transfer_staff', {
    p_staff_id: d.staff_id,
    p_to_canteen_id: d.to_canteen_id,
    p_effective_on: d.effective_on,
    p_new_shift_id: d.new_shift_id ?? undefined,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(data, { status: 201 });
}
