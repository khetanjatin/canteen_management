import { NextResponse } from 'next/server';
import { UuidSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { getServerSettingsEnv } from '@/lib/env';

export async function GET(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/backups');
  if (!auth.ok) {
    return auth.response;
  }

  if (!auth.accessToken) {
    return NextResponse.json({ error: 'Missing active session token' }, { status: 401 });
  }

  const url = new URL(request.url);
  const runId = url.searchParams.get('runId');
  if (runId && !UuidSchema.safeParse(runId).success) {
    return NextResponse.json({ error: 'Invalid runId' }, { status: 400 });
  }

  try {
    const { workerUrl } = getServerSettingsEnv();
    const targetUrl = runId
      ? `${workerUrl}/backup/download?runId=${encodeURIComponent(runId)}`
      : `${workerUrl}/backup/download`;

    const workerRes = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
      },
    });

    if (!workerRes.ok) {
      const payload = (await workerRes.json().catch(() => ({}))) as { error?: string };
      return NextResponse.json(
        { error: payload.error ?? `Download failed (${workerRes.status})` },
        { status: workerRes.status >= 400 && workerRes.status < 500 ? workerRes.status : 502 },
      );
    }

    const bytes = await workerRes.arrayBuffer();
    const disposition =
      workerRes.headers.get('content-disposition') ??
      'attachment; filename="canteen-backup-latest.zip"';

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': disposition,
        'Cache-Control': 'no-store',
      },
    });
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
