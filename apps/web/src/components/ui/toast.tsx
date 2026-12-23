'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { Toaster, toast as sonnerToast } from 'sonner';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface ToastInput {
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
}

interface ToastContextValue {
  toast: (input: ToastInput) => void;
  success: (title: string, description?: string, action?: ToastInput['action']) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string, action?: ToastInput['action']) => void;
  warning: (title: string, description?: string) => void;
  dismiss: (id?: string | number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

function dispatchToast(input: ToastInput): string | number {
  const options = {
    description: input.description,
    duration: input.durationMs ?? (input.variant === 'error' ? 6000 : 4000),
    action: input.action
      ? {
          label: input.action.label,
          onClick: input.action.onClick,
        }
      : undefined,
  };

  if (input.variant === 'error') {
    return sonnerToast.error(input.title, options);
  }
  if (input.variant === 'success') {
    return sonnerToast.success(input.title, options);
  }
  if (input.variant === 'warning') {
    return sonnerToast.warning(input.title, options);
  }
  return sonnerToast(input.title, options);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const value = useMemo<ToastContextValue>(
    () => ({
      toast: (input) => {
        dispatchToast(input);
      },
      success: (title, description, action) =>
        dispatchToast({ title, description, variant: 'success', action }),
      error: (title, description) => dispatchToast({ title, description, variant: 'error' }),
      info: (title, description, action) =>
        dispatchToast({ title, description, variant: 'info', action }),
      warning: (title, description) => dispatchToast({ title, description, variant: 'warning' }),
      dismiss: (id) => sonnerToast.dismiss(id),
    }),
    [],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Toaster
        position="bottom-right"
        closeButton
        toastOptions={{
          style: {
            background: '#FFFFFF',
            color: '#18181B',
            border: '1px solid #E4E4E7',
            borderRadius: '8px',
            boxShadow:
              '0 4px 16px -2px rgba(24, 24, 27, 0.06), 0 2px 6px -1px rgba(24, 24, 27, 0.04)',
          },
        }}
      />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
