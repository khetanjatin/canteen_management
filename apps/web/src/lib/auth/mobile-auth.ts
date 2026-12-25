import { getActiveProfileByIdPg, getPgPool, verifyAuthToken } from '@gla-canteen/db';
import type { AuthProfileSummary } from '@gla-canteen/shared';
import { NextResponse } from 'next/server';
import { readBearerToken } from '@/lib/auth/session';
import { getAuthJwtSecret, getDatabaseUrl } from '@/lib/env';

export const MOBILE_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export function mobileOptionsResponse(): NextResponse {
  return new NextResponse(null, { status: 204, headers: MOBILE_CORS_HEADERS });
}

export function mobileJsonResponse(body: unknown, status: number = 200): NextResponse {
  return NextResponse.json(body, { status, headers: MOBILE_CORS_HEADERS });
}

export type MobileAuthResult =
  { ok: true; user: AuthProfileSummary } | { ok: false; response: NextResponse };

export async function requireMobileUser(request: Request): Promise<MobileAuthResult> {
  const token = readBearerToken(request);
  if (!token) {
    return { ok: false, response: mobileJsonResponse({ error: 'Unauthorized' }, 401) };
  }

  const secret = getAuthJwtSecret();
  const claims = verifyAuthToken(token, secret, 'access');
  if (!claims) {
    return { ok: false, response: mobileJsonResponse({ error: 'Invalid or expired token' }, 401) };
  }

  const pool = getPgPool(getDatabaseUrl());
  const profile = await getActiveProfileByIdPg(pool, claims.sub, claims.sv);
  if (!profile) {
    return {
      ok: false,
      response: mobileJsonResponse({ error: 'Account inactive or missing profile' }, 401),
    };
  }

  return {
    ok: true,
    user: {
      id: profile.id,
      username: profile.username,
      name: profile.name,
      role: profile.role,
      canteen_id: profile.canteen_id,
    },
  };
}
