'use client';

import { useState, type FormEvent } from 'react';
import { ChangePasswordSchema } from '@gla-canteen/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/ui/states';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';

export function ChangePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    const parsed = ChangePasswordSchema.safeParse({
      current_password: currentPassword,
      new_password: newPassword,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid password input.');
      return;
    }

    setSaving(true);
    try {
      const response = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(payload.error ?? 'Failed to update password.');
        return;
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Password updated successfully.');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        return;
      }
      setError('Unable to reach server.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-md space-y-4">
      <FormField label="Current password" htmlFor="current_password" required>
        <Input
          id="current_password"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          disabled={saving}
          required
        />
      </FormField>

      <FormField label="New password" htmlFor="new_password" hint="Minimum 8 characters." required>
        <Input
          id="new_password"
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          disabled={saving}
          required
        />
      </FormField>

      <FormField label="Confirm new password" htmlFor="confirm_password" required>
        <Input
          id="confirm_password"
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          disabled={saving}
          required
        />
      </FormField>

      {error ? (
        <div
          role="alert"
          className="bg-status-danger-soft text-status-danger-text rounded-ds border border-status-danger-soft px-3 py-2 text-small"
        >
          {error}
        </div>
      ) : null}

      {success ? (
        <div
          role="status"
          className="bg-status-success-soft text-status-success-text rounded-ds border border-status-success-soft px-3 py-2 text-small"
        >
          {success}
        </div>
      ) : null}

      <Button type="submit" loading={saving}>
        {saving ? 'Updating password...' : 'Update password'}
      </Button>
    </form>
  );
}
