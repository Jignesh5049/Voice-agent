import React from 'react';
import { cn } from '@/lib/utils';
import { OrderStatus } from '@/types';

interface StatusBadgeProps {
  status:
    | OrderStatus
    | 'Available'
    | 'Out of Stock'
    | 'Delivery'
    | 'Pickup'
    | 'Dine-in'
    | 'Gold'
    | 'Silver'
    | 'Bronze'
    | 'None';
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, className }) => {
  let badgeStyle = 'bg-[var(--brand-bg)] text-[var(--brand-text-muted)] border-[var(--brand-border)]';
  let dotStyle = 'bg-[var(--brand-text-muted)]';
  let showLiveDot = false;
  const label = status;

  switch (status) {
    // Order statuses
    case 'Received':
      badgeStyle = 'bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]';
      dotStyle = 'bg-[var(--brand-primary)]';
      showLiveDot = true;
      break;
    case 'In Kitchen':
      badgeStyle = 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]';
      dotStyle = 'bg-[var(--brand-accent)]';
      showLiveDot = true;
      break;
    case 'Ready':
      badgeStyle = 'bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]';
      dotStyle = 'bg-[var(--status-success)]';
      showLiveDot = true;
      break;
    case 'Completed':
      badgeStyle = 'bg-[var(--brand-bg)] text-[var(--brand-text)] border-[var(--brand-border)]';
      dotStyle = 'bg-[var(--brand-text-muted)]';
      showLiveDot = true;
      break;
    case 'Cancelled':
      badgeStyle = 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]';
      dotStyle = 'bg-[var(--status-danger)]';
      showLiveDot = true;
      break;

    // Menu Availability
    case 'Available':
      badgeStyle = 'bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]';
      dotStyle = 'bg-[var(--status-success)]';
      showLiveDot = true;
      break;
    case 'Out of Stock':
      badgeStyle = 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]';
      dotStyle = 'bg-[var(--status-danger)]';
      showLiveDot = true;
      break;

    // Order Types — warm champagne & espresso hierarchy
    case 'Delivery':
      badgeStyle = 'bg-[#F6EDE5] text-[#7D4D2B] border-[#E6D2C0]';
      dotStyle = 'bg-[var(--brand-accent)]';
      break;
    case 'Pickup':
      badgeStyle = 'bg-[var(--brand-bg)] text-[var(--brand-primary-dark)] border-[var(--brand-secondary)]';
      dotStyle = 'bg-[var(--brand-primary)]';
      break;
    case 'Dine-in':
      badgeStyle = 'bg-[#F4ECEE] text-[var(--brand-primary-dark)] border-[#DFCED3]';
      dotStyle = 'bg-[var(--brand-primary-dark)]';
      break;

    // Loyalty Status Tiers
    case 'Gold':
      badgeStyle = 'bg-[#FBF3E8] text-[#8A561E] border-[#E7CEAC]';
      dotStyle = 'bg-[#B87950]';
      break;
    case 'Silver':
      badgeStyle = 'bg-[var(--brand-bg)] text-[var(--brand-text)] border-[var(--brand-border)]';
      dotStyle = 'bg-[var(--brand-text-muted)]';
      break;
    case 'Bronze':
      badgeStyle = 'bg-[#F7EFE9] text-[#7B4B34] border-[#E4D1C5]';
      dotStyle = 'bg-[#9E674C]';
      break;
    case 'None':
      badgeStyle = 'bg-[var(--brand-bg)] text-[var(--brand-text-muted)] border-[var(--brand-border)]';
      dotStyle = 'bg-[var(--brand-border)]';
      break;
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap',
        badgeStyle,
        className,
      )}
    >
      {showLiveDot && <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', dotStyle)} />}
      {label}
    </span>
  );
};
