'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface TabOption<T extends string = string> {
  id: T;
  label: string;
  count?: number;
  disabled?: boolean;
}

export function UnderlineTabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: readonly TabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={cn('flex flex-wrap items-center gap-4 border-b border-web-border', className)}
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={tab.disabled}
            onClick={() => onChange(tab.id)}
            className={cn(
              'relative -mb-px inline-flex items-center gap-1.5 rounded-t-ds border-b-2 px-2 py-2.5 text-body-strong transition-colors duration-fast ease-calm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 disabled:pointer-events-none disabled:opacity-50',
              active
                ? 'border-brand text-brand-text'
                : 'border-transparent text-ink-secondary hover:bg-brand-soft/60 hover:text-ink-primary',
            )}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined ? (
              <span
                className={cn(
                  'rounded-ds-full px-1.5 py-0.2 text-caption tabular-nums',
                  active ? 'bg-brand-soft text-brand-text' : 'bg-subtle text-ink-secondary',
                )}
              >
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function TabsPanel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="tabpanel" className={cn('pt-4', className)}>
      {children}
    </div>
  );
}
