import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DEFAULT_LOCALE = 'en-IN';
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const CURRENCY_LOCALE = 'en-IN';
export const CURRENCY_CODE = 'INR';

export function formatPrice(value: number): string {
  return new Intl.NumberFormat(CURRENCY_LOCALE, {
    style: 'currency',
    currency: CURRENCY_CODE,
  }).format(value);
}

export function formatDate(dateString: string, timeZone = DEFAULT_TIMEZONE): string {
  const date = new Date(dateString);
  return date.toLocaleDateString(DEFAULT_LOCALE, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  });
}

export function formatTime(dateString: string, timeZone = DEFAULT_TIMEZONE): string {
  const date = new Date(dateString);
  return date.toLocaleTimeString(DEFAULT_LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone,
  });
}

export function getLocalISODate(date: Date = new Date(), timeZone = DEFAULT_TIMEZONE): string {
  // Use en-CA locale because its default format matches YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function formatTimezoneLabel(timeZone?: string | null): string {
  if (!timeZone) return 'store local';
  if (timeZone === 'Asia/Kolkata' || timeZone === 'Asia/Calcutta') return 'IST';
  const segment = timeZone.split('/').pop() || timeZone;
  return segment.replace(/_/g, ' ');
}
