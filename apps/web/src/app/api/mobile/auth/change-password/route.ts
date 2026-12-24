import { changeOwnPasswordPg, getPgPool } from '@gla-canteen/db';
import { ChangePasswordSchema } from '@gla-canteen/shared';
import {
  mobileJsonResponse,
  mobileOptionsResponse,
  requireMobileUser,
} from '@/lib/auth/mobile-auth';
import { getDatabaseUrl } from '@/lib/env';

export async function OPTIONS() {
  return mobileOptionsResponse();
}

export async function POST(request: Request) {
  const auth = await requireMobileUser(request);
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = ChangePasswordSchema.safeParse(rawBody);
  if (!parsed.success) {
    return mobileJsonResponse(
      { error: parsed.error.issues[0]?.message ?? 'Invalid password input' },
      400,
    );
  }

  try {
    const pool = getPgPool(getDatabaseUrl());
    await changeOwnPasswordPg(pool, auth.user.id, parsed.data);
    return mobileJsonResponse({ ok: true }, 200);
  } catch (err) {
    return mobileJsonResponse(
      { error: err instanceof Error ? err.message : 'Unable to change password' },
      400,
    );
  }
}
