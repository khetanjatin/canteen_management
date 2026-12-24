import { getPgPool, refreshSessionPg } from '@gla-canteen/db';
import { z } from 'zod';
import { mobileJsonResponse, mobileOptionsResponse } from '@/lib/auth/mobile-auth';
import { getAuthJwtSecret, getDatabaseUrl } from '@/lib/env';

const RefreshSchema = z.object({
  refresh_token: z.string().min(1),
});

export async function OPTIONS() {
  return mobileOptionsResponse();
}

export async function POST(request: Request) {
  const rawBody = await request.json().catch(() => null);
  const parsed = RefreshSchema.safeParse(rawBody);
  if (!parsed.success) {
    return mobileJsonResponse({ error: 'refresh_token is required' }, 400);
  }

  try {
    const pool = getPgPool(getDatabaseUrl());
    const secret = getAuthJwtSecret();
    const refreshed = await refreshSessionPg(pool, secret, parsed.data.refresh_token);
    if (!refreshed) {
      return mobileJsonResponse({ error: 'Invalid or expired refresh token' }, 401);
    }
    return mobileJsonResponse(refreshed, 200);
  } catch (err) {
    return mobileJsonResponse(
      { error: err instanceof Error ? err.message : 'Session refresh failed' },
      500,
    );
  }
}
