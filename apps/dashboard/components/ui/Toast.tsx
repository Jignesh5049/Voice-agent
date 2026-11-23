'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

export const ToastContainer: React.FC = () => {
  const { toasts, dismiss } = useToast();

  const icons = {
    success: <CheckCircle2 className="h-4 w-4 text-[var(--status-success)]" />,
    error: <AlertCircle className="h-4 w-4 text-[var(--status-danger)]" />,
    warning: <AlertTriangle className="h-4 w-4 text-[var(--status-warning)]" />,
    info: <Info className="h-4 w-4 text-[var(--brand-primary)]" />,
  };

  const borders = {
    success: 'border-[var(--status-success-border)] bg-[var(--brand-surface)]',
    error: 'border-[var(--status-danger-border)] bg-[var(--brand-surface)]',
    warning: 'border-[var(--status-warning-border)] bg-[var(--brand-surface)]',
    info: 'border-[var(--brand-border)] bg-[var(--brand-surface)]',
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0">
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className={cn(
              'pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-[var(--shadow-elevated)]',
              borders[toast.type || 'info'],
            )}
          >
            <div className="shrink-0 mt-0.5">{icons[toast.type || 'info']}</div>

            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-[var(--brand-text)]">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs text-[var(--brand-text-muted)] leading-relaxed">{toast.description}</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 p-1 rounded-lg text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-bg)] transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
export default ToastContainer;
