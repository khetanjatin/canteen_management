'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { AlertCircle, Check, ChevronRight, Inbox } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './button';

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'bg-canvas flex flex-col items-center justify-center rounded-ds-md border border-web-border px-6 py-10 text-center',
        className,
      )}
    >
      <div className="bg-brand-soft text-brand-text mb-3 flex size-11 items-center justify-center rounded-ds-full border border-[#CBE5DF]">
        {icon ?? <Inbox className="size-5" aria-hidden="true" />}
      </div>
      <p className="text-body-strong text-ink-primary">{title}</p>
      {description ? (
        <p className="mt-1 max-w-sm text-small text-ink-secondary">{description}</p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'bg-status-danger-soft flex flex-col items-start justify-between gap-3 rounded-ds-md border border-[#FECACA] p-4 sm:flex-row sm:items-center',
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="text-status-danger-text mt-0.5 size-4 shrink-0" />
        <div>
          <p className="text-body-strong text-status-danger-text">{title}</p>
          <p className="text-small text-status-danger-text/90">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <Button type="button" size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumbs({
  items,
  className,
}: {
  items: readonly BreadcrumbItem[];
  className?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className={cn('flex items-center gap-1.5 text-small', className)}>
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
            {idx > 0 ? (
              <ChevronRight className="size-3.5 text-ink-muted" aria-hidden="true" />
            ) : null}
            {item.href && !isLast ? (
              <Link
                href={item.href}
                className="text-ink-secondary transition-colors duration-fast hover:text-ink-primary"
              >
                {item.label}
              </Link>
            ) : (
              <span className={cn(isLast ? 'font-medium text-ink-primary' : 'text-ink-secondary')}>
                {item.label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  meta,
  icon,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        'bg-brand-soft flex flex-col gap-3 rounded-ds-md border border-[#CBE5DF] px-4 py-3.5 md:flex-row md:items-center md:justify-between',
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {icon ? (
          <div className="bg-brand flex size-9 shrink-0 items-center justify-center rounded-ds-md text-white">
            {icon}
          </div>
        ) : null}
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-heading text-ink-primary tracking-tight">{title}</h1>
            {meta}
          </div>
          {description ? <p className="text-body text-ink-secondary">{description}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="block text-small font-medium text-ink-primary">
        {label}
        {required ? <span className="ml-0.5 text-status-danger">*</span> : null}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-caption text-status-danger-text">
          {error}
        </p>
      ) : hint ? (
        <p className="text-caption text-ink-secondary">{hint}</p>
      ) : null}
    </div>
  );
}

export function SettingRow({
  label,
  description,
  error,
  htmlFor,
  children,
  className,
}: {
  label: string;
  description?: string;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center',
        className,
      )}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <label htmlFor={htmlFor} className="block text-body-strong text-ink-primary">
          {label}
        </label>
        {description ? <p className="text-small text-ink-secondary">{description}</p> : null}
        {error ? <p className="text-caption text-status-danger-text">{error}</p> : null}
      </div>
      <div className="w-full shrink-0 sm:w-72">{children}</div>
    </div>
  );
}

export interface StepperStep {
  id: string;
  label: string;
  description?: string;
}

export function Stepper({
  steps,
  currentStepIndex,
  className,
}: {
  steps: readonly StepperStep[];
  currentStepIndex: number;
  className?: string;
}) {
  return (
    <ol className={cn('flex flex-wrap items-center gap-3', className)} aria-label="Progress steps">
      {steps.map((step, idx) => {
        const done = idx < currentStepIndex;
        const current = idx === currentStepIndex;
        return (
          <li key={step.id} className="flex items-center gap-2.5">
            <span
              className={cn(
                'flex size-6 items-center justify-center rounded-ds-full border text-caption font-semibold tabular-nums transition-colors duration-fast',
                done
                  ? 'border-brand bg-brand text-white'
                  : current
                    ? 'border-brand bg-brand-soft text-brand-text'
                    : 'border-hairline bg-surface text-ink-muted',
              )}
            >
              {done ? <Check className="size-3.5" /> : idx + 1}
            </span>
            <div className="leading-tight">
              <div
                className={cn(
                  'text-small font-medium',
                  current || done ? 'text-ink-primary' : 'text-ink-muted',
                )}
              >
                {step.label}
              </div>
              {step.description ? (
                <div className="text-caption text-ink-muted">{step.description}</div>
              ) : null}
            </div>
            {idx < steps.length - 1 ? (
              <div className="mx-1 hidden h-px w-6 bg-hairline sm:block" aria-hidden="true" />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
