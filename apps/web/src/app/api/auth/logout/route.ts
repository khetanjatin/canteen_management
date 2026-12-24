import { NextResponse } from 'next/server';
import { buildClearedSessionCookieEntries } from '@/lib/auth/session';
import { getBasePath, withBasePath } from '@/lib/paths';

export async function POST() {
  const response = NextResponse.json({
    ok: true,
    loginUrl: withBasePath('/login', getBasePath()),
  });

  for (const cookie of buildClearedSessionCookieEntries()) {
    response.cookies.set(cookie.name, cookie.value, cookie.options);
  }

  return response;
}
