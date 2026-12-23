'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Building2,
  CornerDownLeft,
  Palette,
  Play,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { StatusBadge } from '@/components/ui/badge';
import { Kbd } from '@/components/ui/controls';
import { useToast } from '@/components/ui/toast';
import { apiFetch } from '@/lib/api-client';
import { getVisibleNavRoutes } from '@/lib/rbac';
import { cn } from '@/lib/utils';
import type { UserRole } from '@gla-canteen/shared';

export interface PaletteCanteenItem {
  id: string;
  name: string;
  type: string;
  is_locked: boolean;
}

export interface PaletteStaffItem {
  id: string;
  employee_code: string;
  name: string;
  canteen_id: string;
  designation: string | null;
}

interface CommandEntry {
  id: string;
  category: 'Page' | 'Canteen' | 'Staff' | 'Quick Action';
  label: string;
  subtitle?: string;
  locked?: boolean;
  onSelect: () => void | Promise<void>;
}

export function CommandPalette({
  open,
  onOpenChange,
  role,
  canteens,
  staff,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: UserRole;
  canteens: readonly PaletteCanteenItem[];
  staff: readonly PaletteStaffItem[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const navItems = getVisibleNavRoutes(role);

  const allEntries = useMemo<CommandEntry[]>(() => {
    const entries: CommandEntry[] = [];

    for (const route of navItems) {
      entries.push({
        id: `page:${route.href}`,
        category: 'Page',
        label: route.label,
        subtitle: route.summary,
        onSelect: () => router.push(route.href),
      });
    }

    entries.push({
      id: 'page:/design-preview',
      category: 'Page',
      label: 'Design System Preview',
      subtitle: 'Inspect shared tokens, typography, badges, and patterns.',
      onSelect: () => router.push('/design-preview'),
    });

    for (const canteen of canteens) {
      entries.push({
        id: `canteen-sales:${canteen.id}`,
        category: 'Canteen',
        label: `${canteen.name} — Sales`,
        subtitle: `${canteen.type.toUpperCase()} canteen workspace`,
        locked: canteen.is_locked,
        onSelect: () => router.push(`/canteens/${canteen.id}/sales`),
      });
      entries.push({
        id: `canteen-stock:${canteen.id}`,
        category: 'Canteen',
        label: `${canteen.name} — Stock & Supplies`,
        subtitle: `Inventory & daily movements`,
        locked: canteen.is_locked,
        onSelect: () => router.push(`/canteens/${canteen.id}/stock`),
      });
    }

    for (const member of staff) {
      entries.push({
        id: `staff:${member.id}`,
        category: 'Staff',
        label: `${member.name} (${member.employee_code})`,
        subtitle: member.designation ?? 'Staff profile',
        onSelect: () => router.push(`/staff?q=${encodeURIComponent(member.employee_code)}`),
      });
    }

    entries.push({
      id: 'action:evaluate-alerts',
      category: 'Quick Action',
      label: 'Evaluate Alert Rules Now',
      subtitle: 'Run attendance & threshold rules across active staff',
      onSelect: async () => {
        const res = await apiFetch('/api/alerts/evaluate', { method: 'POST' });
        const body = (await res.json().catch(() => ({}))) as {
          created_count?: number;
          error?: string;
        };
        if (!res.ok) {
          toast.error('Evaluation failed', body.error);
          return;
        }
        toast.success('Alerts evaluated', `${body.created_count ?? 0} new alert(s) created.`);
        router.push('/alerts');
      },
    });

    if (role === 'super_admin') {
      entries.push({
        id: 'action:run-backup',
        category: 'Quick Action',
        label: 'Run Manual Backup Now',
        subtitle: 'Jump to Backups & trigger backup archive',
        onSelect: () => router.push('/backups'),
      });
    }

    return entries;
  }, [canteens, navItems, role, router, staff, toast]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries.slice(0, 14);
    return allEntries
      .filter(
        (e) =>
          e.label.toLowerCase().includes(q) ||
          (e.subtitle ?? '').toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q),
      )
      .slice(0, 18);
  }, [allEntries, query]);

  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onOpenChange(false);
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) =>
          filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length,
        );
      } else if (event.key === 'Enter' && filtered[safeIndex]) {
        event.preventDefault();
        const chosen = filtered[safeIndex];
        onOpenChange(false);
        setQuery('');
        void chosen?.onSelect();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filtered, onOpenChange, open, safeIndex]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="fixed inset-0 bg-zinc-950/30"
        onClick={() => onOpenChange(false)}
        aria-hidden="true"
      />
      <div className="bg-canvas shadow-raised relative z-10 w-full max-w-xl overflow-hidden rounded-ds-lg border border-hairline">
        <div className="flex items-center gap-2.5 border-b border-hairline px-3.5 py-2.5">
          <Search className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to page, canteen, staff member, or quick action…"
            className="w-full bg-transparent text-body text-ink-primary placeholder:text-ink-muted outline-none"
          />
          <Kbd>Esc</Kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-small text-ink-muted">
              No matching pages, canteens, or staff found.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === safeIndex;
              const Icon =
                item.category === 'Canteen'
                  ? Building2
                  : item.category === 'Staff'
                    ? Users
                    : item.category === 'Quick Action'
                      ? Play
                      : item.id === 'page:/design-preview'
                        ? Palette
                        : ArrowRight;

              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onOpenChange(false);
                    setQuery('');
                    void item.onSelect();
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-3 rounded-ds px-3 py-2 text-left transition-colors duration-fast',
                    active ? 'bg-brand-soft text-ink-primary' : 'text-ink-primary hover:bg-subtle',
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={cn(
                        'size-4 shrink-0',
                        active ? 'text-brand-text' : 'text-ink-muted',
                      )}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-body-strong">{item.label}</span>
                        {item.locked ? <StatusBadge status="locked" /> : null}
                      </div>
                      {item.subtitle ? (
                        <div className="truncate text-caption text-ink-secondary">
                          {item.subtitle}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-caption text-ink-muted">{item.category}</span>
                    {active ? <CornerDownLeft className="size-3 text-brand-text" /> : null}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-hairline bg-surface px-3.5 py-2 text-caption text-ink-muted">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <Kbd>Enter</Kbd> open
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <RefreshCw className="size-3" /> Cmd/Ctrl + K
          </span>
        </div>
      </div>
    </div>
  );
}
