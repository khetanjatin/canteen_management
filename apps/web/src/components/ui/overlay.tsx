'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Tooltip({
  content,
  children,
  className,
}: {
  content: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <span
      className={cn('relative inline-flex', className)}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      {children}
      {visible && content ? (
        <span
          role="tooltip"
          className="bg-ink-primary text-canvas shadow-raised pointer-events-none absolute bottom-full left-1/2 z-50 mb-1.5 -translate-x-1/2 rounded-ds px-2 py-1 text-caption whitespace-nowrap"
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}

export function Popover({
  open,
  onOpenChange,
  trigger,
  align = 'left',
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  align?: 'left' | 'right';
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDocMouseDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onOpenChange(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onOpenChange(false);
    }
    window.addEventListener('mousedown', onDocMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onDocMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <div>{trigger}</div>
      {open ? (
        <div
          className={cn(
            'bg-canvas shadow-raised absolute top-full z-50 mt-1.5 rounded-ds-md border border-hairline',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  footer,
  widthClass = 'max-w-lg',
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  widthClass?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onOpenChange(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <div
        className="fixed inset-0 bg-zinc-950/25 transition-opacity duration-normal ease-calm"
        onClick={() => onOpenChange(false)}
        aria-hidden="true"
      />
      <aside
        className={cn(
          'bg-canvas shadow-raised relative z-10 flex h-full w-full flex-col border-l border-hairline transition-transform duration-slow ease-calm',
          widthClass,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-hairline px-5 py-4">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-title text-ink-primary">{title}</h2>
            {description ? <p className="text-small text-ink-secondary">{description}</p> : null}
          </div>
          <button
            type="button"
            aria-label="Close drawer"
            onClick={() => onOpenChange(false)}
            className="rounded-ds p-1 text-ink-muted transition-colors duration-fast hover:bg-subtle hover:text-ink-primary focus-visible:ring-2 focus-visible:ring-brand/30"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">{children}</div>

        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-hairline bg-surface px-5 py-3">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>
  );
}

export const Sheet = Drawer;
