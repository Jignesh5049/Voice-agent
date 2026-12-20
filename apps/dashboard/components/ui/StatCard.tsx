'use client';

import React from 'react';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number;
  icon?: React.ReactNode;
  trend?: number;
  trendLabel?: string;
  description?: string;
  className?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  trend,
  trendLabel = 'vs yesterday',
  description,
  className,
}) => {
  const hasNonZeroTrend = trend !== undefined && trend !== 0;
  const isPositive = trend !== undefined && trend > 0;

  return (
    <div
      className={cn(
        'bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-5 shadow-[var(--shadow-card)] transition-colors hover:border-[var(--brand-secondary)]',
        className,
      )}
    >
      <p className="text-xs font-normal text-[var(--brand-text-muted)]">{title}</p>

      <div className="mt-3">
        <p className="font-heading text-[28px] leading-none font-medium text-[var(--brand-text)] tabular-nums">
          {value}
        </p>
      </div>

      <div className="mt-3 flex items-center gap-2 text-xs min-h-5">
        {hasNonZeroTrend && (
          <span
            className={cn(
              'font-medium tabular-nums shrink-0',
              isPositive ? 'text-[var(--status-success)]' : 'text-[var(--status-danger)]',
            )}
          >
            {isPositive ? '+' : ''}
            {trend}%
          </span>
        )}
        <span className="text-[var(--brand-text-muted)] truncate">
          {trend === 0
            ? `No change ${trendLabel}`
            : hasNonZeroTrend
              ? trendLabel
              : description}
        </span>
      </div>
    </div>
  );
};
