import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-ds-md text-body-strong transition-colors duration-fast ease-calm disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:border-brand',
  {
    variants: {
      variant: {
        default: 'bg-brand text-white hover:bg-brand-hover border border-transparent',
        primary: 'bg-brand text-white hover:bg-brand-hover border border-transparent',
        secondary:
          'border border-brand/45 bg-canvas text-brand-text hover:bg-brand-soft hover:border-brand',
        outline:
          'border border-brand/45 bg-canvas text-brand-text hover:bg-brand-soft hover:border-brand',
        ghost: 'text-ink-secondary hover:bg-brand-soft/60 hover:text-brand-text',
        destructive:
          'border border-transparent bg-status-danger-solid text-white hover:bg-[#B91C1C]',
        danger: 'border border-transparent bg-status-danger-solid text-white hover:bg-[#B91C1C]',
        link: 'text-brand-text underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-8 px-2.5 text-small',
        md: 'h-9 px-3.5 text-body',
        default: 'h-9 px-3.5 text-body',
        lg: 'h-10 px-5 text-body',
        icon: 'size-8',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export function Button({
  className,
  variant,
  size,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export interface IconButtonProps extends Omit<ButtonProps, 'size'> {
  'aria-label': string;
  size?: 'sm' | 'md';
}

export function IconButton({
  className,
  variant = 'ghost',
  size = 'md',
  ...props
}: IconButtonProps) {
  return (
    <Button
      variant={variant}
      size="icon"
      className={cn(size === 'sm' ? 'size-7' : 'size-8', className)}
      {...props}
    />
  );
}

export { buttonVariants };
