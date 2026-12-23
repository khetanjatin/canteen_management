import { NextResponse } from 'next/server';
import { UuidSchema } from '@gla-canteen/shared';
import { z } from 'zod';
import { requireApiRole } from '@/lib/auth/server';
import { getServerSettingsEnv } from '@/lib/env';

const ClearActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('request'),
    reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(300),
  }),
  z.object({
    action: z.literal('approve'),
    request_id: UuidSchema,
  }),
  z.object({
    action: z.literal('issue_token'),
    request_id: UuidSchema,
  }),
  z.object({
    action: z.literal('execute'),
    request_id: UuidSchema,
    confirmation_token: z.string().trim().min(1),
  }),
]);

export async function POST(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/backups');
  if (!auth.ok) {
    return auth.response;
  }

  if (!auth.accessToken) {
    return NextResponse.json({ error: 'Missing active session token' }, { status: 401 });
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = ClearActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid clear-all-data request' },
      { status: 400 },
    );
  }

  const { workerUrl } = getServerSettingsEnv();
  const data = parsed.data;

  let workerPath = '/clear-all/request';
  let workerBody: Record<string, unknown> = {};

  switch (data.action) {
    case 'request':
      workerPath = '/clear-all/request';
      workerBody = { reason: data.reason };
      break;
    case 'approve':
      workerPath = '/clear-all/approve';
      workerBody = { request_id: data.request_id };
      break;
    case 'issue_token':
      workerPath = '/clear-all/issue-token';
      workerBody = { request_id: data.request_id };
      break;
    case 'execute':
      workerPath = '/clear-all/execute';
      workerBody = {
        request_id: data.request_id,
        confirmation_token: data.confirmation_token,
      };
      break;
  }

  try {
    const workerRes = await fetch(`${workerUrl}${workerPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${auth.accessToken}`,
      },
      body: JSON.stringify(workerBody),
    });

    const payload = (await workerRes.json().catch(() => ({}))) as { error?: string };
    if (!workerRes.ok) {
      return NextResponse.json(
        { error: payload.error ?? `Clear-all action failed (${workerRes.status})` },
        { status: workerRes.status >= 400 && workerRes.status < 500 ? workerRes.status : 502 },
      );
    }

    return NextResponse.json(payload, { status: data.action === 'request' ? 201 : 200 });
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
