import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getCachedSessionProfile } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export default async function UnauthorizedPage() {
  const profile = await getCachedSessionProfile();
  const canReturnHome = Boolean(profile && WEB_PORTAL_ROLES.includes(profile.role));

  return (
    <main className="bg-surface flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center gap-2 text-status-locked-text">
            <ShieldAlert className="size-5" aria-hidden="true" />
            <CardTitle>Access restricted</CardTitle>
          </div>
          <CardDescription>
            {profile
              ? `Signed in as @${profile.username} (${profile.role}). Your role does not permit access to the requested resource.`
              : 'Your session does not have permission to view this page.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          {canReturnHome ? (
            <Link href="/">
              <Button type="button">Return to overview</Button>
            </Link>
          ) : null}
          <SignOutButton />
        </CardContent>
      </Card>
    </main>
  );
}
