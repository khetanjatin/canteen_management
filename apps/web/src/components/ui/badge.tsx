import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Lock } from 'lucide-react';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-ds-full border border-transparent px-2 py-0.5 text-caption font-medium transition-colors duration-fast whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'bg-brand-soft text-brand-text border-[#BCE3DC]',
        accent: 'bg-brand-soft text-brand-text border-[#BCE3DC]',
        secondary: 'bg-subtle text-ink-secondary border-web-border',
        outline: 'bg-canvas text-ink-secondary border-web-border',
        success: 'bg-status-success-soft text-status-success-text',
        emerald: 'bg-status-emerald-soft text-status-emerald-text',
        warning: 'bg-status-warning-soft text-status-warning-text',
        orange: 'bg-status-orange-soft text-status-orange-text',
        destructive: 'bg-status-danger-soft text-status-danger-text',
        danger: 'bg-status-danger-soft text-status-danger-text',
        info: 'bg-status-info-soft text-status-info-text',
        purple: 'bg-status-purple-soft text-status-purple-text',
        indigo: 'bg-status-indigo-soft text-status-indigo-text',
        locked: 'bg-status-locked-soft text-status-locked-text',
      },
    },
    defaultVariants: {
      variant: 'secondary',
    },
  },
);

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>['variant']>;

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export type OperationalStatus =
  | 'open'
  | 'locked'
  | 'verified'
  | 'pending'
  | 'draft'
  | 'finalized'
  | 'paid'
  | 'active'
  | 'inactive'
  | 'snoozed'
  | 'resolved'
  | 'ok'
  | 'low'
  | 'critical'
  | 'success'
  | 'failed'
  | 'running'
  | 'sub'
  | 'main'
  | 'tracked'
  | 'late'
  | 'absent'
  | 'leave';

const STATUS_STYLE_MAP: Record<OperationalStatus, { variant: BadgeVariant; label: string }> = {
  open: { variant: 'success', label: 'Open' },
  locked: { variant: 'locked', label: 'Locked' },
  verified: { variant: 'emerald', label: 'Verified' },
  pending: { variant: 'warning', label: 'Pending' },
  draft: { variant: 'warning', label: 'Draft' },
  finalized: { variant: 'info', label: 'Finalized' },
  paid: { variant: 'emerald', label: 'Paid' },
  active: { variant: 'success', label: 'Active' },
  inactive: { variant: 'secondary', label: 'Inactive' },
  snoozed: { variant: 'orange', label: 'Snoozed' },
  resolved: { variant: 'emerald', label: 'Resolved' },
  ok: { variant: 'success', label: 'In Stock' },
  low: { variant: 'orange', label: 'Low Stock' },
  critical: { variant: 'danger', label: 'Critical' },
  success: { variant: 'success', label: 'Success' },
  failed: { variant: 'danger', label: 'Failed' },
  running: { variant: 'info', label: 'Running' },
  sub: { variant: 'info', label: 'Sub Canteen' },
  main: { variant: 'purple', label: 'Main Canteen' },
  tracked: { variant: 'accent', label: 'Stock Tracked' },
  late: { variant: 'orange', label: 'Late' },
  absent: { variant: 'danger', label: 'Absent' },
  leave: { variant: 'indigo', label: 'Leave' },
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: OperationalStatus;
  label?: string;
  className?: string;
}) {
  const cfg = STATUS_STYLE_MAP[status];
  return (
    <Badge variant={cfg.variant} className={className}>
      {status === 'locked' ? <Lock className="size-3" aria-hidden="true" /> : null}
      <span>{label ?? cfg.label}</span>
    </Badge>
  );
}
