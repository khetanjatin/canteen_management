import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from '@gla-canteen/db';

export const ACCESS_COOKIE_NAME = 'gla_access_token';
export const REFRESH_COOKIE_NAME = 'gla_refresh_token';

const isProd = process.env.NODE_ENV === 'production';

export interface SessionCookieEntry {
  name: string;
  value: string;
  options: {
    httpOnly: boolean;
    sameSite: 'lax';
    secure: boolean;
    path: string;
    maxAge: number;
  };
}

export function buildSessionCookieEntries(session: {
  access_token: string;
  refresh_token: string;
}): SessionCookieEntry[] {
  const baseOptions = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isProd,
    path: '/',
  };

  return [
    {
      name: ACCESS_COOKIE_NAME,
      value: session.access_token,
      options: {
        ...baseOptions,
        maxAge: ACCESS_TOKEN_TTL_SECONDS,
      },
    },
    {
      name: REFRESH_COOKIE_NAME,
      value: session.refresh_token,
      options: {
        ...baseOptions,
        maxAge: REFRESH_TOKEN_TTL_SECONDS,
      },
    },
  ];
}

export function buildClearedSessionCookieEntries(): SessionCookieEntry[] {
  const baseOptions = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isProd,
    path: '/',
    maxAge: 0,
  };
  return [
    { name: ACCESS_COOKIE_NAME, value: '', options: baseOptions },
    { name: REFRESH_COOKIE_NAME, value: '', options: baseOptions },
  ];
}

export function readBearerToken(request: Request): string | null {
  const auth = request.headers.get('authorization');
  if (!auth || !auth.startsWith('Bearer ')) {
    return null;
  }
  const token = auth.slice('Bearer '.length).trim();
  return token || null;
}
