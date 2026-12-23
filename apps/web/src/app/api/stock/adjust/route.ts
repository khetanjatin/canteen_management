import { NextResponse } from 'next/server';
import { AdjustStockRpcSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/stock');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = AdjustStockRpcSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid stock adjustment payload',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const { data, error } = await auth.supabase.rpc('adjust_stock', parsed.data);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ adjustment: data });
}
