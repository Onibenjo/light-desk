import { MAX_MESSAGE_CHARS } from "./format";
import type { Word } from "./wordTypes";

/**
 * Lines 1 to 3: the word in its own script and its number (then " · reference"),
 * the transliteration, Strong's pronunciation (left out when the source has none).
 * Line 1 is the script, a space and the id, so a right-to-left word reads the same.
 */
export function wordHeader(word: Word, reference?: string): string {
  const first = `${word.script} ${word.id}${reference ? ` · ${reference}` : ""}`;
  return [first, word.translit, word.pron].filter((_, i) => i < 2 || word.pron).join("\n");
}

/** The log label: "agapē · G26". */
export function wordLabel(word: Word): string {
  return `${word.translit} · ${word.id}`;
}

/** Lines 1 to 3 only. */
export function wordOnly(word: Word, reference?: string): string {
  return wordHeader(word, reference);
}

/** What one copy of a word puts on the clipboard, and what the log keeps about it. */
export function cardCopy(
  word: Word,
  opts: { reference?: string; only?: boolean; part?: number },
): { text: string; parts: number; index: number; meta: Record<string, unknown> } {
  const parts = wordParts(word, { reference: opts.reference });
  const only = opts.only === true;
  const index = only ? 0 : (opts.part ?? 0);
  const meta: Record<string, unknown> = { strongs: word.id, wordOnly: only };
  if (opts.reference) meta.reference = opts.reference;
  if (!only && index > 0) meta.part = index + 1;
  return { text: only ? wordOnly(word, opts.reference) : parts[index], parts: parts.length, index, meta };
}

/**
 * The post as parts, each within `max`; one part when it fits. Each part
 * repeats the header. The entry is split at single spaces, greedily, and
 * only cut mid-run when one run alone is longer than the room after the header.
 * Rejoining the parts' entry text with " " gives Strong's text back verbatim.
 */
export function wordParts(
  word: Word,
  opts: { reference?: string; max?: number } = {},
): string[] {
  const max = opts.max ?? MAX_MESSAGE_CHARS;
  const header = wordHeader(word, opts.reference);
  const full = `${header}\n${word.entry}`;
  if (full.length <= max) return [full];

  const room = Math.max(1, max - header.length - 1);
  const bodies: string[] = [];
  let current: string | null = null;
  for (let run of word.entry.split(" ")) {
    if (current !== null && current.length + 1 + run.length <= room) {
      current += " " + run;
      continue;
    }
    if (current !== null) bodies.push(current);
    while (run.length > room) {
      bodies.push(run.slice(0, room));
      run = run.slice(room);
    }
    current = run;
  }
  if (current !== null) bodies.push(current);
  return bodies.map((b) => `${header}\n${b}`);
}
