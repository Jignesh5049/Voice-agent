import React from 'react';
import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  action,
  className,
}) => {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center p-8 border border-dashed border-[var(--brand-border)] rounded-xl bg-[var(--brand-surface)]',
        className,
      )}
    >
      <div className="p-3.5 bg-[var(--brand-bg)] border border-[var(--brand-border)] rounded-full text-[var(--brand-primary)] mb-3.5">
        <Icon className="h-5 w-5 stroke-[1.5]" />
      </div>
      <h3 className="font-heading text-sm font-semibold text-[var(--brand-text)]">{title}</h3>
      <p className="mt-1 text-xs text-[var(--brand-text-muted)] max-w-sm leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};
