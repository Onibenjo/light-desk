/**
 * Checks what is typed into the YouTube figures form with the rules the route
 * applies, so a bad entry is told off on the page and never sent. Numbers go to
 * the route as JSON numbers; nothing here returns NaN or a string for them.
 */

export const HOURS_SENTENCE = "Watch time is hours, like 654.2";
export const COUNT_SENTENCE = "Enter a whole number";

export type Typed = { ok: true; value: number | null } | { ok: false; error: string };

/** Hours: digits with at most one decimal place, using a dot. Empty clears it. */
export function parseHours(text: string): Typed {
  const t = text.trim();
  if (t === "") return { ok: true, value: null };
  if (!/^\d+(\.\d)?$/.test(t)) return { ok: false, error: HOURS_SENTENCE };
  const value = Number(t);
  return Number.isFinite(value) && value <= 1_000_000 ? { ok: true, value } : { ok: false, error: HOURS_SENTENCE };
}

/** A count: a whole number. Empty clears it. */
export function parseCount(text: string): Typed {
  const t = text.trim();
  if (t === "") return { ok: true, value: null };
  if (!/^\d+$/.test(t)) return { ok: false, error: COUNT_SENTENCE };
  const value = Number(t);
  return Number.isSafeInteger(value) ? { ok: true, value } : { ok: false, error: COUNT_SENTENCE };
}
