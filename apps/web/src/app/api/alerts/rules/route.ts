import { NextResponse } from 'next/server';
import { UpsertAlertRuleSchema, type Json } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';

export async function POST(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/api/alerts/rules');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = UpsertAlertRuleSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid alert rule payload',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase.rpc('upsert_alert_rule', {
    p_key: d.key,
    p_enabled: d.enabled,
    p_config: d.config as unknown as Json,
    p_notify_email: d.notify_email,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ rule: data });
}
