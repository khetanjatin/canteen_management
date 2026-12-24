'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Boxes, Building2, CalendarClock, ReceiptIndianRupee, Truck, Users } from 'lucide-react';
import type { Canteen } from '@gla-canteen/shared';
import { formatDisplayDate } from '@gla-canteen/shared/design/tokens';
import { StatusBadge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { PageHeader } from '@/components/ui/states';
import { cn } from '@/lib/utils';
import type { WorkspaceClockContext } from '@/lib/workspace/server-time';

export type WorkspaceSection = 'stock' | 'supplies' | 'sales';

export function CanteenWorkspaceHeader({
  canteen,
  canteens,
  clock,
  activeSection,
  baseRouteMode,
}: {
  canteen: Canteen;
  canteens: readonly Canteen[];
  clock: WorkspaceClockContext;
  activeSection: WorkspaceSection;
  baseRouteMode: 'per_canteen' | 'flat';
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingCanteenId, setPendingCanteenId] = useState<string | null>(null);

  function sectionHref(canteenId: string, section: WorkspaceSection): string {
    return baseRouteMode === 'per_canteen'
      ? `/canteens/${canteenId}/${section}`
      : `/${section}?canteenId=${canteenId}`;
  }

  function handleCanteenChange(nextCanteenId: string) {
    setPendingCanteenId(nextCanteenId);
    startTransition(() => {
      router.push(sectionHref(nextCanteenId, activeSection));
    });
  }

  const displayedCanteenId = isPending && pendingCanteenId ? pendingCanteenId : canteen.id;

  const formattedDate = formatDisplayDate(clock.businessDate) || clock.businessDate;

  return (
    <div className="space-y-4">
      <PageHeader
        title={canteen.name}
        icon={<Building2 className="size-4" aria-hidden="true" />}
        meta={
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge status={canteen.type === 'main' ? 'main' : 'sub'} label={canteen.type} />
            <StatusBadge
              status={canteen.track_stock ? 'tracked' : 'inactive'}
              label={canteen.track_stock ? 'Stock tracked' : 'Untracked stock'}
            />
            <StatusBadge status={canteen.is_locked ? 'locked' : 'open'} />
          </div>
        }
        description={
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="size-3.5 text-ink-muted" aria-hidden="true" />
            <span>
              Business date:{' '}
              <strong className="font-medium text-ink-primary">{formattedDate}</strong> (
              {clock.timezone}, cutoff {clock.cutoff}h)
            </span>
          </span>
        }
        actions={
          <div className="flex items-center gap-2">
            <label
              htmlFor="workspace_canteen_select"
              className="text-small text-ink-secondary whitespace-nowrap"
            >
              Canteen
            </label>
            <div className="w-52">
              <Select
                id="workspace_canteen_select"
                value={displayedCanteenId}
                disabled={isPending}
                onChange={(e) => handleCanteenChange(e.target.value)}
              >
                {canteens.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.type})
                  </option>
                ))}
              </Select>
            </div>
          </div>
        }
      />

      <nav
        aria-label="Canteen workspace sections"
        className="flex flex-wrap items-center gap-1 border-b border-web-border"
      >
        {(
          [
            { id: 'sales', label: 'Sales', icon: ReceiptIndianRupee },
            { id: 'stock', label: 'Stock', icon: Boxes },
            { id: 'supplies', label: 'Supplies', icon: Truck },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <Link
              key={tab.id}
              href={sectionHref(canteen.id, tab.id)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px inline-flex items-center gap-2 rounded-t-ds border-b-2 px-3 py-2.5 text-body font-medium transition-colors duration-fast whitespace-nowrap',
                active
                  ? 'border-brand text-brand-text'
                  : 'border-transparent text-ink-secondary hover:bg-brand-soft/60 hover:text-ink-primary',
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              <span>{tab.label}</span>
            </Link>
          );
        })}

        <Link
          href={`/staff?canteenId=${canteen.id}`}
          className="-mb-px inline-flex items-center gap-2 rounded-t-ds border-b-2 border-transparent px-3 py-2.5 text-body font-medium text-ink-secondary transition-colors duration-fast whitespace-nowrap hover:bg-brand-soft/60 hover:text-ink-primary"
        >
          <Users className="size-4" aria-hidden="true" />
          <span>Staff & Attendance</span>
        </Link>
      </nav>
    </div>
  );
}
