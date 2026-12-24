import { NextResponse } from 'next/server';
import {
  AdminResetPasswordSchema,
  UuidSchema,
  adminResetUserPassword,
  createCanteenServiceClient,
} from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { getOptionalServiceRoleKey, getPublicSupabaseEnv } from '@/lib/env';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiRole(['super_admin'], '/users');
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: 'Invalid user ID' }, { status: 400 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = AdminResetPasswordSchema.safeParse({
    target_user_id: id,
    new_password:
      rawBody && typeof rawBody === 'object' && 'new_password' in rawBody
        ? rawBody.new_password
        : '',
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid password reset input' },
      { status: 400 },
    );
  }

  try {
    const { supabaseUrl, supabaseAnonKey } = getPublicSupabaseEnv();
    const serviceRoleKey = getOptionalServiceRoleKey();

    if (serviceRoleKey) {
      const adminClient = createCanteenServiceClient({ supabaseUrl, serviceRoleKey });
      const { data: targetProfile, error: targetError } = await adminClient
        .from('profiles')
        .select('id')
        .eq('id', id)
        .single();

      if (targetError || !targetProfile) {
        return NextResponse.json({ error: 'Target user not found' }, { status: 404 });
      }

      const { error: updateError } = await adminClient.auth.admin.updateUserById(id, {
        password: parsed.data.new_password,
      });
      if (updateError) {
        return NextResponse.json({ error: updateError.message }, { status: 400 });
      }

      await adminClient.from('audit_log').insert({
        table_name: 'profiles',
        row_id: id,
        action: 'ADMIN_PASSWORD_RESET',
        actor: auth.profile.id,
      });

      return NextResponse.json({ ok: true, user_id: id });
    }

    const res = await adminResetUserPassword(
      {
        supabaseUrl,
        anonKey: supabaseAnonKey,
        accessToken: auth.accessToken,
      },
      parsed.data,
    );

    return NextResponse.json(res);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to reset user password' },
      { status: 400 },
    );
  }
}
