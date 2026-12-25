import { executeDbRequest, getPgPool } from '@gla-canteen/db';
import { DbQueryRequestSchema } from '@gla-canteen/shared';
import {
  mobileJsonResponse,
  mobileOptionsResponse,
  requireMobileUser,
} from '@/lib/auth/mobile-auth';
import { getDatabaseUrl } from '@/lib/env';

export async function OPTIONS() {
  return mobileOptionsResponse();
}

export async function POST(request: Request) {
  const rawBody = await request.json().catch(() => null);
  const parsed = DbQueryRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return mobileJsonResponse(
      {
        data: null,
        error: {
          code: '22023',
          message: parsed.error.issues[0]?.message ?? 'Invalid query request',
        },
      },
      400,
    );
  }

  const isPublicEndpoint =
    parsed.data.kind === 'rpc' &&
    (parsed.data.fn === 'get_mobile_version_config' || parsed.data.fn === 'log_biometric_event');

  let userId: string | null = null;
  if (!isPublicEndpoint) {
    const auth = await requireMobileUser(request);
    if (!auth.ok) {
      return auth.response;
    }
    userId = auth.user.id;
  }

  const pool = getPgPool(getDatabaseUrl());
  const result = await executeDbRequest(pool, userId, parsed.data, { enforceUserMode: true });
  return mobileJsonResponse(result, 200);
}
