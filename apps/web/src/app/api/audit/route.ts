import { NextResponse } from 'next/server';
import { queryAuditLogs } from '@/lib/audit/server';
import { requireApiRole } from '@/lib/auth/server';

export async function GET(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/api/audit');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const url = new URL(request.url);
    const data = await queryAuditLogs(auth.supabase, url.searchParams);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load audit log' },
      { status: 500 },
    );
  }
}
