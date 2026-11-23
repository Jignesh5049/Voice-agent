'use client';

import React from 'react';
import { Modal } from './Modal';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  isDanger?: boolean;
  isLoading?: boolean;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isDanger = true,
  isLoading = false,
}) => {
  const footer = (
    <>
      <button
        type="button"
        disabled={isLoading}
        onClick={onClose}
        className="px-4 py-2 border border-[var(--brand-border)] bg-[var(--brand-surface)] rounded-lg text-xs font-medium text-[var(--brand-text)] hover:bg-[var(--brand-bg)] transition-colors disabled:opacity-50 cursor-pointer"
      >
        {cancelText}
      </button>
      <button
        type="button"
        disabled={isLoading}
        onClick={onConfirm}
        className={cn(
          'px-4 py-2 rounded-lg text-xs font-semibold text-white transition-colors flex items-center justify-center min-w-[84px] disabled:opacity-50 cursor-pointer',
          isDanger
            ? 'bg-[var(--status-danger)] hover:opacity-90'
            : 'bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-dark)]',
        )}
      >
        {isLoading ? (
          <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
        ) : (
          confirmText
        )}
      </button>
    </>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} footer={footer} size="sm">
      <div className="flex gap-3.5 items-start">
        {isDanger && (
          <div className="shrink-0 p-2.5 bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] rounded-lg text-[var(--status-danger)]">
            <AlertTriangle className="h-5 w-5" />
          </div>
        )}
        <p className="text-xs text-[var(--brand-text-muted)] leading-relaxed pt-0.5">{description}</p>
      </div>
    </Modal>
  );
};
