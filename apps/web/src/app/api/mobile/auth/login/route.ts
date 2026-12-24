import { getPgPool, loginWithUsernamePg } from '@gla-canteen/db';
import { LoginWithUsernameSchema } from '@gla-canteen/shared';
import { mobileJsonResponse, mobileOptionsResponse } from '@/lib/auth/mobile-auth';
import { getAuthJwtSecret, getDatabaseUrl } from '@/lib/env';

export async function OPTIONS() {
  return mobileOptionsResponse();
}

export async function POST(request: Request) {
  const rawBody = await request.json().catch(() => null);
  const parsed = LoginWithUsernameSchema.safeParse(rawBody);
  if (!parsed.success) {
    return mobileJsonResponse({ error: 'Invalid username or password' }, 400);
  }

  try {
    const pool = getPgPool(getDatabaseUrl());
    const secret = getAuthJwtSecret();
    const result = await loginWithUsernamePg(pool, secret, parsed.data);
    return mobileJsonResponse(result, 200);
  } catch (err) {
    return mobileJsonResponse(
      { error: err instanceof Error ? err.message : 'Invalid username or password' },
      401,
    );
  }
}
