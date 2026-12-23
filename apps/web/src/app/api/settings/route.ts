import { NextResponse } from 'next/server';
import { AppSettingsUpdateSchema } from '@gla-canteen/shared';
import { requireApiRole } from '@/lib/auth/server';
import { getServerSettingsEnv } from '@/lib/env';
import { loadSettingsData, saveSettingsViaRpc } from '@/lib/settings/server';

export async function GET() {
  const auth = await requireApiRole(['super_admin'], '/settings');
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const data = await loadSettingsData(auth.supabase);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to load settings' },
      { status: 500 },
    );
  }
}

export async function PUT(request: Request) {
  const auth = await requireApiRole(['super_admin'], '/settings');
  if (!auth.ok) {
    return auth.response;
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = AppSettingsUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid settings payload',
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  try {
    const { encryptionKey } = getServerSettingsEnv();
    const saveResult = await saveSettingsViaRpc(auth.supabase, parsed.data, encryptionKey);
    const data = await loadSettingsData(auth.supabase);

    return NextResponse.json({
      ok: true,
      result: saveResult,
      data,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to save settings' },
      { status: 400 },
    );
  }
}
