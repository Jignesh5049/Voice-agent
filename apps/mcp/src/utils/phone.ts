/**
 * Phone normalisation for the MCP side, mirroring
 * apps/api/src/common/utils/phone.ts. Both ends must agree or a lookup here
 * misses a customer the API stored under a different shape.
 *
 * Everything arriving here is untrusted: a carrier's caller ID, a number the
 * caller read aloud and the ASR transcribed, or an unresolved template string.
 */

const DEFAULT_COUNTRY_CODE = "61";

/**
 * Values that mean "no usable number" rather than a number.
 *
 * `{{system__caller_id}}` is the important one: if ElevenLabs cannot resolve
 * the variable it passes the literal template through, and without this guard
 * we would store "{{system__caller_id}}" as someone's phone number. Same class
 * of bug as the old `call_abc123` placeholder being passed as a conversationId.
 */
const NON_NUMBERS = new Set([
  "anonymous",
  "unknown",
  "private",
  "restricted",
  "withheld",
  "unavailable",
  "blocked",
  "null",
  "undefined",
]);

export function isUsablePhoneInput(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const s = raw.trim().toLowerCase();
  if (!s) return false;
  if (s.includes("{{") || s.includes("}}")) return false;
  if (NON_NUMBERS.has(s)) return false;
  return /\d/.test(s);
}

/**
 * Returns E.164 (e.g. "+61412345678"), or null if the input cannot be read as a
 * valid AU number. Null means "don't store it, don't look it up" — never fall
 * back to the raw string.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!isUsablePhoneInput(raw)) return null;

  const trimmed = String(raw).trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  if (hasPlus) {
    if (digits.length < 8 || digits.length > 15) return null;
    return `+${digits}`;
  }

  // 0412345678 — national format with trunk prefix.
  if (digits.startsWith("0") && digits.length === 10) {
    return `+${DEFAULT_COUNTRY_CODE}${digits.slice(1)}`;
  }

  // 61412345678 — country code, plus dropped.
  if (digits.startsWith(DEFAULT_COUNTRY_CODE) && digits.length === 11) {
    return `+${digits}`;
  }

  // 412345678 — trunk prefix dropped, which is what a caller reading their
  // own number aloud typically does.
  if (digits.length === 9) {
    return `+${DEFAULT_COUNTRY_CODE}${digits}`;
  }

  return null;
}

/** "+61412345678" → "0412 345 678", so the agent can read it back for confirmation. */
export function formatForSpeech(e164: string | null | undefined): string | null {
  if (!e164) return null;
  const m = /^\+61(\d{9})$/.exec(e164);
  if (!m) return e164;
  const n = `0${m[1]}`;
  return `${n.slice(0, 4)} ${n.slice(4, 7)} ${n.slice(7)}`;
}
