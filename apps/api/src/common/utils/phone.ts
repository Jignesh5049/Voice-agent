/**
 * Phone normalisation to E.164, defaulting to Australia (+61).
 *
 * Callers speak numbers in whatever shape they like — "0412 345 678",
 * "412345678", "(08) 8327 1534". Twilio needs E.164, and `Customer.phone` is
 * unique, so the same person reaching us twice in two formats would otherwise
 * create two records and lose their loyalty history.
 *
 * Normalise on every write AND every lookup, or the two disagree.
 */

const DEFAULT_COUNTRY_CODE = "61";

/** Digits only, preserving a leading + if present. */
function strip(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Returns the number in E.164 (e.g. "+61412345678"), or null if it cannot be
 * interpreted as a valid AU number. Null means "don't store this, don't text
 * it" — never fall back to the raw string, or the unique constraint drifts.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;

  const s = strip(raw);
  if (!s) return null;

  // Already international.
  if (s.startsWith("+")) {
    const digits = s.slice(1);
    // E.164 allows at most 15 digits; anything under 8 is not a real number.
    if (digits.length < 8 || digits.length > 15) return null;
    return `+${digits}`;
  }

  // 0412345678 / 0883271534 — national format with trunk prefix.
  if (s.startsWith("0") && s.length === 10) {
    return `+${DEFAULT_COUNTRY_CODE}${s.slice(1)}`;
  }

  // 61412345678 — country code without the plus.
  if (s.startsWith(DEFAULT_COUNTRY_CODE) && s.length === 11) {
    return `+${s}`;
  }

  // 412345678 / 883271534 — trunk prefix dropped, which is exactly what a
  // caller reading their number aloud tends to do.
  if (s.length === 9) {
    return `+${DEFAULT_COUNTRY_CODE}${s}`;
  }

  return null;
}

/**
 * True if this looks like a mobile that can actually receive SMS.
 * AU mobiles are +61 4xx xxx xxx. Landlines (+61 8 ...) silently fail at
 * Twilio, so confirmation texts should be skipped rather than attempted.
 */
export function isSmsCapable(e164: string | null | undefined): boolean {
  if (!e164) return false;
  return /^\+614\d{8}$/.test(e164);
}

/** Speech-friendly rendering so the agent can read a number back for confirmation. */
export function formatForSpeech(e164: string | null | undefined): string | null {
  if (!e164) return null;
  const m = /^\+61(\d{9})$/.exec(e164);
  if (!m) return e164;
  const n = `0${m[1]}`;
  return `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`;
}
