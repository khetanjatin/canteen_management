import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiRole } from '@/lib/auth/server';
import { getServerSettingsEnv } from '@/lib/env';

const PurgeRequestSchema = z.object({
  cutoff_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid YYYY-MM-DD cutoff date'),
  confirmation_token: z.string().trim().min(1).optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/backups');
  if (!auth.ok) {
    return auth.response;
  }

  if (!auth.accessToken) {
    return NextResponse.json({ error: 'Missing active session token' }, { status: 401 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = PurgeRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid purge request' },
      { status: 400 },
    );
  }

  try {
    const { workerUrl } = getServerSettingsEnv();
    const workerRes = await fetch(`${workerUrl}/purge`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.accessToken}`,
      },
      body: JSON.stringify(parsed.data),
    });

    const payload = (await workerRes.json().catch(() => ({}))) as { error?: string };
    if (!workerRes.ok) {
      return NextResponse.json(
        { error: payload.error ?? `Purge failed (${workerRes.status})` },
        { status: workerRes.status >= 400 && workerRes.status < 500 ? workerRes.status : 502 },
      );
    }

    return NextResponse.json(payload);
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
