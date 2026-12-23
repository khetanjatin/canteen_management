import { NextResponse } from 'next/server';
import { UpsertItemSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { parseCatalogItemFilters, queryCatalogItems } from '@/lib/master-data/catalog';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/catalog');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const data = await queryCatalogItems(auth.supabase, parseCatalogItemFilters(url.searchParams));
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load catalog items' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/catalog');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertItemSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid item input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const { name, name_hindi, description, category_id, unit_id, mrp, is_active } = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_item', {
    p_name: name,
    p_name_hindi: name_hindi ?? undefined,
    p_description: description ?? undefined,
    p_category_id: category_id,
    p_unit_id: unit_id,
    p_mrp: mrp,
    p_is_active: is_active,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ item: data }, { status: 201 });
}
