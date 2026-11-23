'use client';

import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export const Drawer: React.FC<DrawerProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = 'md',
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const sizeClasses = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-2xl',
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 overflow-hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.45 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onClose}
              className="absolute inset-0 bg-[var(--brand-text)]"
            />

            <div className="pointer-events-none fixed inset-y-0 right-0 flex pl-8 sm:pl-10">
              <motion.div
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className={cn('pointer-events-auto w-screen', sizeClasses[size])}
              >
                <div className="flex h-full flex-col bg-[var(--brand-surface)] shadow-[var(--shadow-elevated)] border-l border-[var(--brand-border)]">
                  <div className="px-6 py-4 border-b border-[var(--brand-border)] flex items-center justify-between bg-[var(--brand-surface)]">
                    <h2 className="font-heading text-base font-semibold text-[var(--brand-text)] truncate pr-2">
                      {title}
                    </h2>
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Close panel"
                      className="p-1.5 rounded-lg text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-bg)] transition-colors border border-transparent hover:border-[var(--brand-border)] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="relative flex-1 overflow-y-auto p-6">{children}</div>

                  {footer && (
                    <div className="border-t border-[var(--brand-border)] px-6 py-4 bg-[var(--brand-bg)]/50">
                      {footer}
                    </div>
                  )}
                </div>
              </motion.div>
            </div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
};
