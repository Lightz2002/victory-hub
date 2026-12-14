// Shared input helpers for server actions.
// Kept out of "use server" files, which may only export async functions.

// Returns an integer, or null for empty input, decimals ("12.5"), text or NaN.
export function parseWholeNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isInteger(n) ? n : null;
}

// True only for real calendar dates in YYYY-MM-DD form.
// Impossible dates (2026-02-30, 2026-13-01) are false and never throw.
export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return false;
  return date.toISOString().slice(0, 10) === value;
}
