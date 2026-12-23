import { NextResponse } from 'next/server';
import { UpsertCanteenSchema, UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(['super_admin'], '/canteens');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid canteen ID' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertCanteenSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid canteen input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const { name, type, location, contact_number, track_stock, is_active } = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_canteen', {
    p_id: id,
    p_name: name,
    p_type: type,
    p_location: location,
    p_contact_number: contact_number,
    p_track_stock: track_stock,
    p_is_active: is_active,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ item: data });
}
