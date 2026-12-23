import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiRole } from '@/lib/auth/server';
import { getServerSettingsEnv } from '@/lib/env';

const RestoreBodySchema = z
  .object({
    confirmation_token: z.string().trim().min(1).optional(),
    backup_base64: z.string().min(1).optional(),
    payload: z.unknown().optional(),
  })
  .refine((data) => Boolean(data.backup_base64 || data.payload !== undefined), {
    message: 'Upload a .zip or .json backup snapshot first.',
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
  const parsed = RestoreBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid restore payload' },
      { status: 400 },
    );
  }

  try {
    const { workerUrl } = getServerSettingsEnv();
    const workerRes = await fetch(`${workerUrl}/backup/restore`, {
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
        { error: payload.error ?? `Restore failed (${workerRes.status})` },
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
