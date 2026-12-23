import type { InputHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  leadingIcon?: ReactNode;
  trailingElement?: ReactNode;
}

export function Input({
  className,
  type = 'text',
  leadingIcon,
  trailingElement,
  ...props
}: InputProps) {
  if (leadingIcon || trailingElement) {
    return (
      <div className="relative flex w-full items-center">
        {leadingIcon ? (
          <span className="pointer-events-none absolute left-2.5 flex items-center text-ink-muted">
            {leadingIcon}
          </span>
        ) : null}
        <input
          type={type}
          className={cn(
            'bg-canvas placeholder:text-ink-muted focus-visible:border-brand focus-visible:ring-brand/30 flex h-9 w-full rounded-ds border border-web-border py-1.5 text-body text-ink-primary transition-colors duration-fast outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:bg-subtle disabled:opacity-60',
            leadingIcon ? 'pl-8' : 'pl-3',
            trailingElement ? 'pr-8' : 'pr-3',
            className,
          )}
          {...props}
        />
        {trailingElement ? (
          <span className="absolute right-2.5 flex items-center">{trailingElement}</span>
        ) : null}
      </div>
    );
  }

  return (
    <input
      type={type}
      className={cn(
        'bg-canvas placeholder:text-ink-muted focus-visible:border-brand focus-visible:ring-brand/30 flex h-9 w-full rounded-ds border border-web-border px-3 py-1.5 text-body text-ink-primary transition-colors duration-fast outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:bg-subtle disabled:opacity-60',
        className,
      )}
      {...props}
    />
  );
}
