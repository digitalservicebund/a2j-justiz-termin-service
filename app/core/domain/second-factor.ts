// The second factor of administrators (ADR 19): a 6-digit TOTP code from an authenticator app.

// Wrong codes in a row before the factor is locked, and for how long.
export const MAX_FAILED_CODES = 5;
export const LOCK_MINUTES = 15;

// The code as typed, without the spaces or hyphen some apps show ("123 456"); null if it is not
// six digits.
export function normalizeCode(input: string): string | null {
  const code = input.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(code) ? code : null;
}
