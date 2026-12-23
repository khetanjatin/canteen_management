'use client';

import { useEffect, useId, useMemo, useRef, useState, type SelectHTMLAttributes } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative w-full">
      <select
        className={cn(
          'bg-canvas text-ink-primary focus-visible:border-brand focus-visible:ring-brand/30 h-9 w-full appearance-none rounded-ds border border-web-border pr-8 pl-3 text-body transition-colors duration-fast outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:bg-subtle disabled:opacity-60',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink-muted"
        aria-hidden="true"
      />
    </div>
  );
}

export interface ComboboxOption {
  value: string;
  label: string;
  description?: string;
}

export function Combobox({
  options,
  value,
  onValueChange,
  placeholder = 'Select an option…',
  searchPlaceholder = 'Search…',
  emptyText = 'No matches found.',
  allowClear = false,
  disabled = false,
  className,
  'aria-label': ariaLabel,
}: {
  options: readonly ComboboxOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  allowClear?: boolean;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  useEffect(() => {
    if (!open) return;
    function handleOutside(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(q) || (o.description ?? '').toLowerCase().includes(q),
    );
  }, [options, query]);

  return (
    <div ref={rootRef} className={cn('relative w-full', className)}>
      <button
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="bg-canvas text-ink-primary focus-visible:border-brand focus-visible:ring-brand/30 flex h-9 w-full items-center justify-between gap-2 rounded-ds border border-web-border px-3 text-left text-body transition-colors duration-fast outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:bg-subtle disabled:opacity-60"
      >
        <span className={cn('truncate', !selected && 'text-ink-muted')}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="flex items-center gap-1">
          {allowClear && value ? (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear selection"
              onClick={(e) => {
                e.stopPropagation();
                onValueChange('');
              }}
              className="rounded p-0.5 text-ink-muted hover:text-ink-primary"
            >
              <X className="size-3.5" />
            </span>
          ) : null}
          <ChevronDown className="size-4 text-ink-muted" aria-hidden="true" />
        </span>
      </button>

      {open ? (
        <div
          id={listboxId}
          role="listbox"
          className="bg-canvas shadow-raised absolute top-full right-0 left-0 z-50 mt-1 overflow-hidden rounded-ds-md border border-hairline"
        >
          <div className="flex items-center gap-2 border-b border-hairline px-2.5 py-2">
            <Search className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-small text-ink-primary placeholder:text-ink-muted outline-none"
            />
          </div>
          <div className="max-h-56 overflow-y-auto p-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-small text-ink-muted">{emptyText}</div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onValueChange(opt.value);
                      setQuery('');
                      setOpen(false);
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-ds px-2.5 py-1.5 text-left text-body transition-colors duration-fast',
                      isSelected
                        ? 'bg-brand-soft text-brand-text'
                        : 'hover:bg-subtle text-ink-primary',
                    )}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{opt.label}</div>
                      {opt.description ? (
                        <div className="truncate text-caption text-ink-muted">
                          {opt.description}
                        </div>
                      ) : null}
                    </div>
                    {isSelected ? <Check className="size-3.5 shrink-0" /> : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
