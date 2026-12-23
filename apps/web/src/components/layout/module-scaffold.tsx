import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { requireSessionProfile } from '@/lib/auth/server';
import { WEB_PORTAL_ROLES } from '@/lib/rbac';

export async function ModuleScaffold({
  path,
  title,
  description,
}: {
  path: string;
  title: string;
  description: string;
}) {
  const profile = await requireSessionProfile(WEB_PORTAL_ROLES, path);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{title} Workspace</CardTitle>
          <CardDescription>
            Role access verified from profile: <strong>{profile.role}</strong>.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-muted-foreground text-sm">
          {profile.role === 'admin'
            ? 'Read-only administrative visibility enabled for your account.'
            : 'Full super-admin controls are enabled for your account.'}
        </CardContent>
      </Card>
    </div>
  );
}
