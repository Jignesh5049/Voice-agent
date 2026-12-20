import type { Status } from './api';

export type Tab = 'Overview' | 'Orders' | 'Analytics' | 'Customers' | 'Account';

export const TABS: readonly Tab[] = [
  'Overview',
  'Orders',
  'Analytics',
  'Customers',
  'Account',
];

export const ORDER_STEPS: readonly Status[] = [
  'PENDING',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'COMPLETED',
];

export const ORDER_CTA: Partial<Record<Status, string>> = {
  PENDING: 'Confirm order',
  CONFIRMED: 'Start preparation',
  PREPARING: 'Mark ready',
  READY: 'Complete order',
};

export const STATUS_DISPLAY: Record<Status, string> = {
  PENDING: 'Received',
  CONFIRMED: 'Confirmed',
  PREPARING: 'In Kitchen',
  READY: 'Ready',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export const errorNote = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Try again.';

export const storeDateTime = (date: string, timeZone = 'Asia/Kolkata') => {
  try {
    return new Date(date).toLocaleString('en-IN', {
      timeZone,
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return date;
  }
};

export const storeTime = (date: string, timeZone = 'Asia/Kolkata') => {
  try {
    return new Date(date).toLocaleTimeString('en-IN', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
};

export function getInitials(name?: string | null, fallback = 'VA'): string {
  const clean = (name || '').trim();
  if (!clean) return fallback;
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function getLoyaltyTier(
  points: number | null | undefined,
): 'Gold' | 'Silver' | 'Bronze' | 'None' {
  if (points === null || points === undefined) return 'None';
  if (points >= 250) return 'Gold';
  if (points >= 150) return 'Silver';
  if (points >= 80) return 'Bronze';
  return 'None';
}

export function formatTimezoneShort(tz?: string | null): string {
  if (!tz || tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') return 'IST';
  const parts = tz.split('/');
  return parts[parts.length - 1].replace(/_/g, ' ');
}

export function formatOrderType(type: string): string {
  switch (type.toUpperCase()) {
    case 'TAKEAWAY':
    case 'PICKUP':
      return 'Pickup';
    case 'DELIVERY':
      return 'Delivery';
    case 'DINE_IN':
    case 'DINE-IN':
      return 'Dine-in';
    default:
      return type
        .toLowerCase()
        .replaceAll('_', ' ')
        .replace(/^./, c => c.toUpperCase());
  }
}
