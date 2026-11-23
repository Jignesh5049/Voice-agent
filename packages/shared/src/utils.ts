// Shared utility functions

// Phone number normalization (AU)
export function normalizePhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("61")) return `+${digits}`;
  if (digits.startsWith("0")) return `+61${digits.slice(1)}`;
  return digits;
}

// Format phone for display
export function formatPhoneForDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("61")) {
    return `(${digits.slice(2, 4)}) ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return phone;
}

// Format price in AUD
export function formatPrice(amount: number): string {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
  }).format(amount);
}

// Get local ISO date string (Australia/Adelaide timezone)
export function getLocalISODate(date: Date): string {
  return date.toLocaleDateString("en-AU", {
    timeZone: "Australia/Adelaide",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}