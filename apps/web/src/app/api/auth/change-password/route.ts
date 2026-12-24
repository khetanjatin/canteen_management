import { changeOwnPasswordPg, getPgPool } from '@gla-canteen/db';
import { ChangePasswordSchema } from '@gla-canteen/shared';
import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { getDatabaseUrl } from '@/lib/env';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function POST(request: Request) {
  const auth = await requireApiRole(WEB_PORTAL_ROLES, '/account');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = ChangePasswordSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid password input',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  try {
    const pool = getPgPool(getDatabaseUrl());
    await changeOwnPasswordPg(pool, auth.profile.id, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to change password' },
      { status: 400 },
    );
  }
}
