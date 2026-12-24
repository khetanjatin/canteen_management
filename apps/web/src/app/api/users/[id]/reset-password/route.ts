import { adminResetPasswordPg, getPgPool } from '@gla-canteen/db';
import { AdminResetPasswordSchema, UuidSchema } from '@gla-canteen/shared';
import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { getDatabaseUrl } from '@/lib/env';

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
    const pool = getPgPool(getDatabaseUrl());
    const res = await adminResetPasswordPg(pool, auth.profile, parsed.data);
    return NextResponse.json(res);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reset password';
    const status = message.toLowerCase().includes('not found') ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
