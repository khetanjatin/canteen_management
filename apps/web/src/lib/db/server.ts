import {
  createPgServiceClient,
  createPgUserClient,
  getPgPool,
  refreshSessionPg,
  verifyAuthToken,
} from '@gla-canteen/db';
import type { CanteenDbClient } from '@gla-canteen/shared';
import { cookies } from 'next/headers';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  buildSessionCookieEntries,
} from '@/lib/auth/session';
import { getAuthJwtSecret, getDatabaseUrl } from '@/lib/env';

export type ServerDbClient = CanteenDbClient;

export async function getServerSessionIdentity(): Promise<{
  userId: string;
  accessToken: string;
} | null> {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_COOKIE_NAME)?.value ?? '';
  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value ?? '';
  const secret = getAuthJwtSecret();

  if (accessToken) {
    const claims = verifyAuthToken(accessToken, secret, 'access');
    if (claims) {
      return { userId: claims.sub, accessToken };
    }
  }

  if (refreshToken) {
    const pool = getPgPool(getDatabaseUrl());
    const refreshed = await refreshSessionPg(pool, secret, refreshToken);
    if (refreshed) {
      try {
        for (const cookie of buildSessionCookieEntries(refreshed.session)) {
          cookieStore.set(cookie.name, cookie.value, cookie.options);
        }
      } catch {
        // Server Components cannot mutate cookies directly; proxy.ts handles cookie refresh.
      }
      return { userId: refreshed.user.id, accessToken: refreshed.session.access_token };
    }
  }

  return null;
}

export async function createServerDbClient(userId?: string): Promise<ServerDbClient> {
  const pool = getPgPool(getDatabaseUrl());
  if (userId) {
    return createPgUserClient(pool, userId);
  }
  const identity = await getServerSessionIdentity();
  if (!identity) {
    throw new Error('Unauthorized: missing authenticated session');
  }
  return createPgUserClient(pool, identity.userId);
}

export function createServerServiceDbClient(): ServerDbClient {
  const pool = getPgPool(getDatabaseUrl());
  return createPgServiceClient(pool);
}
