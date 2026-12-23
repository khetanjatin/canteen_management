import { ChangePasswordForm } from '@/components/auth/change-password-form';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/states';
import { requireSessionProfile } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export default async function AccountPage() {
  const profile = await requireSessionProfile(WEB_PORTAL_ROLES, '/account');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account & Security"
        description={`Signed in as @${profile.username} (${profile.role}).`}
      />

      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>
            Update your password without exposing your internal account email.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>
    </div>
  );
}
