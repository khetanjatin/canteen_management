import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireApiRole } from '@/lib/auth/server';
import { getServerSettingsEnv } from '@/lib/env';

const TestEmailRequestSchema = z.object({
  recipient: z.string().trim().email('Enter a valid recipient email').optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/settings');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => ({}));
  const candidate =
    rawBody && typeof rawBody === 'object' && 'recipient' in rawBody && rawBody.recipient === ''
      ? {}
      : rawBody;

  const parsed = TestEmailRequestSchema.safeParse(candidate);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid recipient email' },
      { status: 400 },
    );
  }

  if (!auth.accessToken) {
    return NextResponse.json({ error: 'Missing active session token' }, { status: 401 });
  }

  try {
    const { workerUrl } = getServerSettingsEnv();
    const workerResponse = await fetch(`${workerUrl}/backup/test-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.accessToken}`,
      },
      body: JSON.stringify(parsed.data),
    });

    const payload = (await workerResponse.json().catch(() => ({}))) as {
      ok?: boolean;
      message_id?: string;
      error?: string;
    };

    if (!workerResponse.ok) {
      return NextResponse.json(
        { error: payload.error ?? `Worker test email failed (${workerResponse.status})` },
        {
          status:
            workerResponse.status >= 400 && workerResponse.status < 500
              ? workerResponse.status
              : 502,
        },
      );
    }

    return NextResponse.json({
      ok: true,
      message_id: payload.message_id ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Failed to contact worker service: ${err.message}`
            : 'Failed to contact worker service',
      },
      { status: 502 },
    );
  }
}
