import { NextResponse } from 'next/server';
import { AppSettingsSchemas } from '@gla-canteen/shared';
import { z } from 'zod';
import { requireApiRole } from '@/lib/auth/server';

const RecipientsBodySchema = z.object({
  backup_recipients: AppSettingsSchemas.backup_recipients,
});

const PolicyBodySchema = z.object({
  require_second_super_admin_for_clear: AppSettingsSchemas.require_second_super_admin_for_clear,
});

export async function PUT(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/backups');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);

  if (rawBody && typeof rawBody === 'object' && 'require_second_super_admin_for_clear' in rawBody) {
    const parsedPolicy = PolicyBodySchema.safeParse(rawBody);
    if (!parsedPolicy.success) {
      return NextResponse.json({ error: 'Invalid policy flag' }, { status: 400 });
    }

    const { error } = await auth.supabase.rpc('save_app_settings', {
      p_settings: {
        require_second_super_admin_for_clear:
          parsedPolicy.data.require_second_super_admin_for_clear,
      },
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({
      ok: true,
      require_second_super_admin_for_clear: parsedPolicy.data.require_second_super_admin_for_clear,
    });
  }

  const parsed = RecipientsBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Enter valid recipient email addresses' },
      { status: 400 },
    );
  }

  const uniqueRecipients = Array.from(
    new Set(parsed.data.backup_recipients.map((email) => email.trim().toLowerCase())),
  );

  const { error } = await auth.supabase.rpc('save_app_settings', {
    p_settings: { backup_recipients: uniqueRecipients },
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, backup_recipients: uniqueRecipients });
}
