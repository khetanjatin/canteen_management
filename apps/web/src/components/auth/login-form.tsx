'use client';

import { useState, type FormEvent } from 'react';
import { LockKeyhole, ShieldCheck } from 'lucide-react';
import { APP_NAME, LoginWithUsernameSchema } from '@gla-canteen/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/ui/states';
import { getBasePath, withBasePath } from '@/lib/paths';

export function LoginForm({ nextPath }: { nextPath: string }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsed = LoginWithUsernameSchema.safeParse({ username, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please enter a valid username and password.');
      return;
    }

    setSubmitting(true);
    try {
      const loginEndpoint = withBasePath('/api/auth/login', getBasePath());
      const response = await fetch(loginEndpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: parsed.data.username,
          password: parsed.data.password,
          next: nextPath,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        redirectTo?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? 'Invalid username or password.');
        return;
      }

      const destination = payload.redirectTo ?? withBasePath('/', getBasePath());
      window.location.assign(destination);
    } catch {
      setError('Unable to reach authentication server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="w-full max-w-[400px]">
      <CardHeader className="space-y-1.5 border-b border-hairline pb-4">
        <div className="flex items-center gap-2.5">
          <span className="bg-brand-soft text-brand-text flex size-8 items-center justify-center rounded-ds border border-[#CCFBF1]">
            <ShieldCheck className="size-4" aria-hidden="true" />
          </span>
          <div>
            <CardTitle>{APP_NAME}</CardTitle>
            <p className="text-caption text-ink-secondary">Operations & Payroll Portal</p>
          </div>
        </div>
        <CardDescription className="pt-1">
          Sign in with your assigned username and password. Contact a super admin for account setup
          or password resets.
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-5">
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Username" htmlFor="username" required>
            <Input
              id="username"
              name="username"
              autoComplete="username"
              placeholder="e.g. superadmin"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={submitting}
              required
            />
          </FormField>

          <FormField label="Password" htmlFor="password" required>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              required
            />
          </FormField>

          {error ? (
            <div
              role="alert"
              className="border-status-danger-soft bg-status-danger-soft text-status-danger-text rounded-ds border px-3 py-2 text-small"
            >
              {error}
            </div>
          ) : null}

          <Button type="submit" className="w-full" loading={submitting}>
            <LockKeyhole className="size-4" aria-hidden="true" />
            <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
