import { NextResponse } from 'next/server';
import { requireApiRole } from '@/lib/auth/server';
import { getServerSettingsEnv } from '@/lib/env';

export async function POST() {
  const auth = await requireApiRole(['super_admin'], '/backups');
  if (!auth.ok) {
    return auth.response;
  }

  if (!auth.accessToken) {
    return NextResponse.json({ error: 'Missing active session token' }, { status: 401 });
  }

  try {
    const { workerUrl } = getServerSettingsEnv();
    const workerRes = await fetch(`${workerUrl}/backup/run-now`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
      },
    });
    const payload = (await workerRes.json().catch(() => ({}))) as { error?: string };

    if (!workerRes.ok) {
      return NextResponse.json(
        { error: payload.error ?? `Worker backup failed (${workerRes.status})` },
        { status: workerRes.status >= 400 && workerRes.status < 500 ? workerRes.status : 502 },
      );
    }

    return NextResponse.json(payload, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Failed contacting worker service: ${err.message}`
            : 'Failed contacting worker service',
      },
      { status: 502 },
    );
  }
}
