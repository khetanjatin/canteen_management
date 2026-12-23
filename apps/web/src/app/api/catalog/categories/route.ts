import { NextResponse } from 'next/server';
import { UpsertCategorySchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import {
  parseCatalogCategoryFilters,
  queryCatalogCategories,
  queryCatalogOptions,
} from '@/lib/master-data/catalog';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function GET(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/catalog');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const [data, options] = await Promise.all([
      queryCatalogCategories(auth.supabase, parseCatalogCategoryFilters(url.searchParams)),
      queryCatalogOptions(auth.supabase),
    ]);
    return NextResponse.json({ ...data, categoryOptions: options.categoryOptions });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load categories' },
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
  const parsed = UpsertCategorySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid category input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const { name, description, stock_mode, is_active } = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_category', {
    p_name: name,
    p_description: description ?? undefined,
    p_stock_mode: stock_mode,
    p_is_active: is_active,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ item: data }, { status: 201 });
}
