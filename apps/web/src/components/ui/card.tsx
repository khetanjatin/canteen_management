import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'bg-canvas text-ink-primary rounded-ds-md border border-web-border shadow-none',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex flex-col gap-1 border-b border-web-border px-5 py-3.5', className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn('text-title text-ink-primary tracking-tight', className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-small text-ink-secondary', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)} {...props} />;
}

export type StatCardTone = 'teal' | 'blue' | 'amber' | 'green' | 'red';

const STAT_TONE_STYLES: Record<StatCardTone, { border: string; tile: string }> = {
  teal: {
    border: 'border-t-brand',
    tile: 'bg-brand-soft text-brand-text',
  },
  blue: {
    border: 'border-t-status-info',
    tile: 'bg-status-info-soft text-status-info-text',
  },
  amber: {
    border: 'border-t-status-locked',
    tile: 'bg-status-locked-soft text-status-locked-text',
  },
  green: {
    border: 'border-t-status-success',
    tile: 'bg-status-success-soft text-status-success-text',
  },
  red: {
    border: 'border-t-status-danger',
    tile: 'bg-status-danger-soft text-status-danger-text',
  },
};

export function StatCard({
  label,
  value,
  delta,
  deltaTone = 'neutral',
  tone = 'teal',
  hint,
  sparkline,
  icon,
  className,
}: {
  label: string;
  value: string | number;
  delta?: string | null;
  deltaTone?: 'positive' | 'negative' | 'neutral' | 'warning';
  tone?: StatCardTone;
  hint?: string;
  sparkline?: readonly number[];
  icon?: ReactNode;
  className?: string;
}) {
  const toneStyle = STAT_TONE_STYLES[tone];
  const deltaClasses =
    deltaTone === 'positive'
      ? 'bg-status-success-soft text-status-success-text'
      : deltaTone === 'negative'
        ? 'bg-status-danger-soft text-status-danger-text'
        : deltaTone === 'warning'
          ? 'bg-status-warning-soft text-status-warning-text'
          : 'bg-subtle text-ink-secondary';

  return (
    <div
      className={cn(
        'bg-canvas flex flex-col justify-between gap-2 rounded-ds-md border border-web-border border-t-2 p-4 transition-colors duration-fast hover:bg-table-zebra',
        toneStyle.border,
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-small font-medium text-ink-secondary">{label}</span>
        {icon ? (
          <span
            className={cn(
              'flex size-8 shrink-0 items-center justify-center rounded-ds-md',
              toneStyle.tile,
            )}
          >
            {icon}
          </span>
        ) : null}
      </div>

      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-stat tabular-nums text-ink-primary">{value}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {delta ? (
              <span
                className={cn(
                  'inline-flex items-center rounded-ds-full px-2 py-0.5 text-caption tabular-nums',
                  deltaClasses,
                )}
              >
                {delta}
              </span>
            ) : null}
            {hint ? <span className="text-caption text-ink-secondary">{hint}</span> : null}
          </div>
        </div>
        {sparkline && sparkline.length >= 2 ? <MiniSparkline points={sparkline} /> : null}
      </div>
    </div>
  );
}

function MiniSparkline({ points }: { points: readonly number[] }) {
  const width = 56;
  const height = 24;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const coords = points
    .map((v, idx) => {
      const x = (idx / Math.max(points.length - 1, 1)) * (width - 2) + 1;
      const y = height - 2 - ((v - min) / span) * (height - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke="#0F766E"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
}
