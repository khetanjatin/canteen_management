import { NextResponse } from 'next/server';
import {
  AdminUpsertAttendanceSchema,
  BulkMarkAttendanceSchema,
  GenerateMonthAttendanceSchema,
} from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function PUT(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = AdminUpsertAttendanceSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid attendance input' },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('admin_upsert_attendance', {
    p_staff_id: d.staff_id,
    p_canteen_id: d.canteen_id,
    p_business_date: d.business_date,
    p_status: d.status,
    p_leave_type_id: d.leave_type_id ?? undefined,
    p_check_in: d.check_in ?? undefined,
    p_check_out: d.check_out ?? undefined,
    p_overtime_minutes: d.overtime_minutes,
    p_note: d.note ?? undefined,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ attendance: data });
}

export async function POST(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/staff');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const action =
    rawBody && typeof rawBody === 'object' && 'action' in rawBody ? rawBody.action : '';

  if (action === 'generate_month') {
    const parsed = GenerateMonthAttendanceSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid attendance generation input' },
        { status: 400 },
      );
    }
    const d = parsed.data;
    const { data, error } = await auth.supabase.rpc('generate_month_attendance', {
      p_canteen_id: d.canteen_id,
      p_month: d.month,
      p_week_off_days: d.week_off_days,
      p_mode: d.mode,
      p_overwrite: d.overwrite,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(data);
  }

  if (action === 'bulk_mark') {
    const parsed = BulkMarkAttendanceSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid bulk mark input' },
        { status: 400 },
      );
    }
    const d = parsed.data;
    const { data, error } = await auth.supabase.rpc('bulk_mark_attendance', {
      p_canteen_id: d.canteen_id,
      p_dates: d.dates,
      p_status: d.status,
      p_staff_ids: d.staff_ids ?? undefined,
      p_leave_type_id: d.leave_type_id ?? undefined,
      p_note: d.note ?? undefined,
      p_overwrite: d.overwrite,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json(data);
  }

  return NextResponse.json({ error: 'Unsupported attendance action' }, { status: 400 });
}
