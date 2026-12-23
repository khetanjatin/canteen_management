'use client';

import { useEffect } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function useUnsavedChangesGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);
}

export function StickyUnsavedBar({
  dirty,
  saving = false,
  summaryText = 'You have unsaved changes',
  onDiscard,
  onSave,
}: {
  dirty: boolean;
  saving?: boolean;
  summaryText?: string;
  onDiscard: () => void;
  onSave: () => void;
}) {
  if (!dirty) return null;

  return (
    <div
      role="status"
      className="bg-canvas shadow-raised sticky bottom-4 z-40 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-ds-lg border border-hairline px-4 py-3 transition-all duration-normal ease-calm"
    >
      <div className="flex items-center gap-2 text-body-strong text-ink-primary">
        <AlertCircle className="size-4 text-status-warning-text" aria-hidden="true" />
        <span>{summaryText}</span>
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={onDiscard}>
          Discard
        </Button>
        <Button type="button" variant="primary" size="sm" loading={saving} onClick={onSave}>
          Save changes
        </Button>
      </div>
    </div>
  );
}
