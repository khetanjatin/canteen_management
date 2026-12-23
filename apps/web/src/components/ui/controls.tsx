'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Switch({
  checked,
  onCheckedChange,
  disabled = false,
  id,
  'aria-label': ariaLabel,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-ds-full border transition-colors duration-fast ease-calm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'border-brand bg-brand' : 'border-hairline bg-subtle',
      )}
    >
      <span
        className={cn(
          'pointer-events-none block size-3.5 rounded-ds-full bg-canvas transition-transform duration-fast ease-calm',
          checked ? 'translate-x-4' : 'translate-x-0.5',
        )}
      />
    </button>
  );
}

export function Checkbox({
  checked,
  onCheckedChange,
  disabled = false,
  id,
  label,
  'aria-label': ariaLabel,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  label?: ReactNode;
  'aria-label'?: string;
}) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'inline-flex items-center gap-2 text-body select-none',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
      )}
    >
      <button
        id={id}
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          'flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
          checked
            ? 'border-brand bg-brand text-white'
            : 'border-hairline bg-canvas hover:bg-subtle',
        )}
      >
        {checked ? <Check className="size-3" strokeWidth={2.5} aria-hidden="true" /> : null}
      </button>
      {label ? <span className="text-body text-ink-primary">{label}</span> : null}
    </label>
  );
}

const AVATAR_TONES = [
  'border-[#BCE3DC] bg-brand-soft text-brand-text',
  'border-[#BFDBFE] bg-status-info-soft text-status-info-text',
  'border-[#DDD6FE] bg-status-purple-soft text-status-purple-text',
  'border-[#FDE68A] bg-status-locked-soft text-status-locked-text',
  'border-[#A7F3D0] bg-status-emerald-soft text-status-emerald-text',
  'border-[#C7D2FE] bg-status-indigo-soft text-status-indigo-text',
  'border-[#FED7AA] bg-status-orange-soft text-status-orange-text',
] as const;

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const clean = name.trim();
  const initials =
    clean
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'U';
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  const toneClass = AVATAR_TONES[hash % AVATAR_TONES.length] ?? AVATAR_TONES[0];
  const dim =
    size === 'sm'
      ? 'size-6 text-caption'
      : size === 'lg'
        ? 'size-9 text-body'
        : 'size-7 text-small';
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-ds-full border font-semibold',
        toneClass,
        dim,
      )}
    >
      {initials}
    </span>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'bg-subtle text-ink-secondary inline-flex h-5 items-center rounded-[4px] border border-hairline px-1.5 font-sans text-caption font-medium',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('bg-subtle animate-pulse rounded-ds', className)} aria-hidden="true" />;
}

export function CopyableId({
  value,
  short = true,
  className,
}: {
  value: string;
  short?: boolean;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable in non-secure context
    }
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void handleCopy();
      }}
      title={`Copy ${value}`}
      aria-label={`Copy ID ${value}`}
      className={cn(
        'bg-subtle text-ink-secondary hover:text-ink-primary inline-flex items-center gap-1 rounded-[4px] border border-hairline px-1.5 py-0.5 font-mono text-caption tabular-nums transition-colors duration-fast',
        className,
      )}
    >
      <span>{short && value.length > 12 ? `${value.slice(0, 8)}…` : value}</span>
      {copied ? <Check className="text-status-success-text size-3" /> : <Copy className="size-3" />}
    </button>
  );
}

const minuteListeners = new Set<() => void>();
let minuteTimer: ReturnType<typeof setInterval> | null = null;

function subscribeMinuteTick(listener: () => void): () => void {
  minuteListeners.add(listener);
  if (!minuteTimer && typeof window !== 'undefined') {
    minuteTimer = setInterval(() => {
      minuteListeners.forEach((fn) => fn());
    }, 60_000);
  }
  return () => {
    minuteListeners.delete(listener);
    if (minuteListeners.size === 0 && minuteTimer) {
      clearInterval(minuteTimer);
      minuteTimer = null;
    }
  };
}

function getMinuteSnapshot(): number {
  return Math.floor(Date.now() / 60_000) * 60_000;
}

function getServerMinuteSnapshot(): null {
  return null;
}

export function RelativeTimestamp({
  iso,
  timezone = 'Asia/Kolkata',
}: {
  iso: string | null | undefined;
  timezone?: string;
}) {
  const nowMs = useSyncExternalStore(
    subscribeMinuteTick,
    getMinuteSnapshot,
    getServerMinuteSnapshot,
  );

  if (!iso) return <span className="text-small text-ink-muted">—</span>;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return <span className="text-small text-ink-muted">{iso}</span>;
  }

  let relative: string | null = null;
  if (nowMs !== null) {
    const diffSec = Math.round((nowMs - dt.getTime()) / 1000);
    const absSec = Math.abs(diffSec);
    relative = 'just now';
    if (absSec >= 86400)
      relative = `${Math.floor(absSec / 86400)}d ${diffSec >= 0 ? 'ago' : 'from now'}`;
    else if (absSec >= 3600)
      relative = `${Math.floor(absSec / 3600)}h ${diffSec >= 0 ? 'ago' : 'from now'}`;
    else if (absSec >= 60)
      relative = `${Math.floor(absSec / 60)}m ${diffSec >= 0 ? 'ago' : 'from now'}`;
  }

  let absolute = iso;
  try {
    absolute = new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: timezone,
    }).format(dt);
  } catch {
    // Fallback
  }

  return (
    <time dateTime={iso} title={absolute} className="text-small tabular-nums text-ink-secondary">
      {relative ? (
        <>
          {relative} <span className="text-ink-muted">({absolute})</span>
        </>
      ) : (
        absolute
      )}
    </time>
  );
}
