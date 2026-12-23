'use client';

import { useState } from 'react';
import { Calendar } from 'lucide-react';
import { formatDisplayDate } from '@gla-canteen/shared/design/tokens';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { Input } from './input';
import { Popover } from './overlay';

function shiftIso(iso: string, deltaDays: number): string {
  const [y = 2026, m = 1, d = 1] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

export function DatePicker({
  value,
  onChange,
  min,
  max,
  disabled = false,
  id,
  'aria-label': ariaLabel,
  className,
}: {
  value: string;
  onChange: (isoDate: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  className?: string;
}) {
  return (
    <div className={cn('relative flex items-center', className)}>
      <Input
        id={id}
        type="date"
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        className="tabular-nums"
      />
    </div>
  );
}

export function DateRangePicker({
  from,
  to,
  referenceDate,
  onChange,
  className,
}: {
  from: string;
  to: string;
  referenceDate: string;
  onChange: (next: { from: string; to: string }) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  const presets = [
    { label: 'Today', from: referenceDate, to: referenceDate },
    {
      label: 'Yesterday',
      from: shiftIso(referenceDate, -1),
      to: shiftIso(referenceDate, -1),
    },
    { label: 'Last 7 days', from: shiftIso(referenceDate, -6), to: referenceDate },
    { label: 'Last 30 days', from: shiftIso(referenceDate, -29), to: referenceDate },
    {
      label: 'This month',
      from: `${referenceDate.slice(0, 7)}-01`,
      to: referenceDate,
    },
  ];

  const summaryLabel =
    from && to
      ? from === to
        ? formatDisplayDate(from)
        : `${formatDisplayDate(from)} – ${formatDisplayDate(to)}`
      : 'Select date range';

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn('gap-2 tabular-nums', className)}
        >
          <Calendar className="size-3.5 text-ink-muted" aria-hidden="true" />
          <span>{summaryLabel}</span>
        </Button>
      }
    >
      <div className="w-80 space-y-3 p-3">
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                onChange({ from: p.from, to: p.to });
                setOpen(false);
              }}
              className="rounded-ds-full border border-hairline bg-surface px-2.5 py-1 text-caption font-medium text-ink-secondary transition-colors duration-fast hover:bg-subtle hover:text-ink-primary"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-hairline pt-3">
          <div className="space-y-1">
            <span className="text-caption text-ink-muted">From</span>
            <DatePicker
              aria-label="Start date"
              value={from}
              onChange={(nextFrom) =>
                onChange({ from: nextFrom, to: to < nextFrom ? nextFrom : to })
              }
            />
          </div>
          <div className="space-y-1">
            <span className="text-caption text-ink-muted">To</span>
            <DatePicker
              aria-label="End date"
              value={to}
              min={from}
              onChange={(nextTo) => onChange({ from, to: nextTo })}
            />
          </div>
        </div>
      </div>
    </Popover>
  );
}
