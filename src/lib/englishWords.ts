// The English behind each Greek and Hebrew word, counted from the verse data.
//
// verseWords.json pairs every word of every verse with its word-for-word
// English (STEPBible's gloss, not the KJV's wording). Counting those pairs
// says which words an English word stands for, most-used first, so an
// operator who knows only "glory" can find doxa and kavod. Pure and
// browser-safe: the build counts, the browser parses and looks up.

import type { VerseWords } from "./verseWords";

/** English word (lowercase a-z) → Strong's ids with how often it stands for each, most-used first. */
export type EnglishIndex = Record<string, [string, number][]>;

/** Dropped from a gloss of more than one word ("the glory" counts for "glory" only); kept when alone. */
export const FILLER: ReadonlySet<string> = new Set(
  "the a an of to and or he she it we they you ye thou i his her its our their my your thy thee him them me us will shall be is are was were has have had hath that in for with from on by at not".split(" "),
);

const byId = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export function countEnglish(verses: VerseWords, limit = 9): EnglishIndex {
  const counts = new Map<string, Map<string, number>>();
  for (const book of verses)
    for (const chapter of book)
      for (const verse of chapter)
        for (const [gloss, id] of verse) {
          const all = gloss.toLowerCase().match(/[a-z]+/g) ?? [];
          for (const word of all.length > 1 ? all.filter((w) => !FILLER.has(w)) : all) {
            let ids = counts.get(word);
            if (!ids) counts.set(word, (ids = new Map()));
            ids.set(id, (ids.get(id) ?? 0) + 1);
          }
        }
  const index: EnglishIndex = {};
  for (const word of [...counts.keys()].sort()) {
    index[word] = [...counts.get(word)!]
      .sort((a, b) => b[1] - a[1] || byId(a[0], b[0]))
      .slice(0, limit);
  }
  return index;
}

const IRREGULAR: Record<string, string> = { hath: "has", doth: "does", saith: "says" };

/** What a KJV form may stand for in the modern English, in the order to try. */
export function kjvForms(word: string): string[] {
  if (IRREGULAR[word]) return [IRREGULAR[word]];
  if (word.endsWith("eth")) {
    const stem = word.slice(0, -3);
    return stem.length >= 2 ? [`${stem}s`, `${stem}es`] : [];
  }
  if (word.endsWith("est")) {
    const stem = word.slice(0, -3);
    return stem.length >= 2 ? [stem, `${stem}e`] : [];
  }
  return [];
}

const isPair = (p: unknown): p is [string, number] =>
  Array.isArray(p) && p.length === 2 && typeof p[0] === "string" && typeof p[1] === "number" && Number.isFinite(p[1]);

/** The English index from an untrusted response: bad entries and bad pairs are left out, never fatal. */
export function parseEnglish(raw: unknown): EnglishIndex {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const index: EnglishIndex = {};
  for (const [word, pairs] of Object.entries(raw)) {
    if (!Array.isArray(pairs)) continue;
    const kept = pairs.filter(isPair);
    if (kept.length) index[word] = kept;
  }
  return index;
}
