import { NextResponse } from 'next/server';
import { UpsertCanteenSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { parseCanteenFilters, queryCanteens } from '@/lib/master-data/canteens';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/canteens');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const filters = parseCanteenFilters(url.searchParams);
    const data = await queryCanteens(auth.supabase, filters);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load canteens' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/canteens');
  if (!auth.ok) {
    return auth.response;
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

  return NextResponse.json({ item: data }, { status: 201 });
}
