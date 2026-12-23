'use client';

import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getBasePath, withBasePath } from '@/lib/paths';

export function SignOutButton() {
  const [busy, setBusy] = useState(false);

  async function handleSignOut() {
    setBusy(true);
    try {
      const response = await fetch(withBasePath('/api/auth/logout', getBasePath()), {
        method: 'POST',
        credentials: 'same-origin',
      });
      const payload = (await response.json().catch(() => ({}))) as { loginUrl?: string };
      window.location.assign(payload.loginUrl ?? withBasePath('/login', getBasePath()));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant="outline" disabled={busy} onClick={() => void handleSignOut()}>
      <LogOut className="size-4" />
      <span>{busy ? 'Signing out...' : 'Sign out'}</span>
    </Button>
  );
}
