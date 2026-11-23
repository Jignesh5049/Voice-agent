'use client';

import React from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  trend?: number;
  trendLabel?: string;
  description?: string;
  className?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  icon,
  trend,
  trendLabel = 'vs yesterday',
  description,
  className,
}) => {
  const isPositive = trend !== undefined && trend >= 0;

  return (
    <div
      className={cn(
        'bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-5 shadow-[var(--shadow-card)] transition-colors hover:border-[var(--brand-secondary)]',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-[var(--brand-text-muted)]">{title}</span>
        <div className="h-8 w-8 rounded-lg bg-[var(--brand-bg)] border border-[var(--brand-border)] flex items-center justify-center text-[var(--brand-primary)] shrink-0">
          {icon}
        </div>
      </div>

      <div className="mt-3">
        <p className="font-heading text-2xl font-semibold tracking-tight text-[var(--brand-text)] tabular-nums">
          {value}
        </p>
      </div>

      <div className="mt-2.5 flex items-center gap-2 text-xs min-h-[20px]">
        {trend !== undefined && (
          <span
            className={cn(
              'inline-flex items-center gap-1 font-medium px-1.5 py-0.5 rounded tabular-nums border',
              isPositive
                ? 'bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]'
                : 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]',
            )}
          >
            {isPositive ? (
              <TrendingUp className="h-3 w-3" />
            ) : (
              <TrendingDown className="h-3 w-3" />
            )}
            {isPositive ? '+' : ''}
            {trend}%
          </span>
        )}
        <span className="text-[var(--brand-text-muted)] truncate">
          {trend !== undefined ? trendLabel : description}
        </span>
      </div>
    </div>
  );
};
