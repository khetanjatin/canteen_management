import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth/login-form';
import { getCachedSessionProfile } from '@/lib/auth/server';
import { getBasePath, sanitizeRedirectTarget } from '@/lib/paths';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = sanitizeRedirectTarget(params.next, getBasePath());
  const profile = await getCachedSessionProfile();

  if (profile) {
    if (WEB_PORTAL_ROLES.includes(profile.role)) {
      redirect(nextPath);
    }
    redirect('/unauthorized');
  }

  return (
    <main className="bg-surface flex min-h-screen items-center justify-center p-6">
      <LoginForm nextPath={nextPath} />
    </main>
  );
}
