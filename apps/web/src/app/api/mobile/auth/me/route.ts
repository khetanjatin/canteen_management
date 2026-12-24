import {
  mobileJsonResponse,
  mobileOptionsResponse,
  requireMobileUser,
} from '@/lib/auth/mobile-auth';

export async function OPTIONS() {
  return mobileOptionsResponse();
}

export async function GET(request: Request) {
  const auth = await requireMobileUser(request);
  if (!auth.ok) {
    return auth.response;
  }
  return mobileJsonResponse({ user: auth.user }, 200);
}
