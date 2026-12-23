import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST() {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/alerts');
  if (!auth.ok) {
    return auth.response;
  }

  const { data, error } = await auth.supabase.rpc('evaluate_alerts_now');
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ result: data });
}
