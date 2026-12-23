import { NextResponse } from 'next/server';
import { AdminResetPasswordSchema, UuidSchema, adminResetUserPassword } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { getPublicSupabaseEnv } from '@/lib/env';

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
