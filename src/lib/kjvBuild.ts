/** Pure helpers for scripts/build-kjv.mts (see README.md, "Rebuilding the KJV text"). */

/** Letters only, lower-cased: what two printings of a verse must agree on. */
export function letters(text: string): string {
  return (text.toLowerCase().match(/\p{L}/gu) ?? []).join("");
}

/**
 * Remove a leading "[…]" psalm title, a leading Psalm 119 letter heading
 * ("ALEPH. ", optionally after the Hebrew letter), and any «…» subscription.
 * The heading pattern matches exactly the 22 headings of Psalm 119 in the
 * previous file (checked when it was written).
 */
export function stripFrame(text: string): string {
  return text
    .replace(/^\s*\[[^\]]*\]\s*/, "")
    .replace(/^\s*(?:[\u0590-\u05FF]\s+)?[A-Z]{2,}\.\s+/, "")
    .replace(/\s*«[^»]*»/g, "")
    .trim();
}

/**
 * The verse inside `current`, given the same verse from a reference text: the
 * shortest prefix of `current` whose letters equal the reference's, plus the
 * punctuation that closes it. Null when `current` does not begin with the
 * reference's letters.
 *
 * It consumes the reference's letters in order through `current`, so a verse
 * that repeats its own opening words, or a note that repeats words of the
 * verse, cannot end it early or late.
 */
export function verseWithin(current: string, reference: string): string | null {
  const want = [...letters(reference)];
  if (want.length === 0) return null;
  const chars = [...current];
  let seen = 0;
  let i = 0;
  for (; i < chars.length && seen < want.length; i++) {
    if (!/\p{L}/u.test(chars[i])) continue;
    if (chars[i].toLowerCase() !== want[seen]) return null;
    seen++;
  }
  if (seen < want.length) return null;
  // Closing punctuation: whatever follows the last letter up to a space or a letter.
  while (i < chars.length && !/[\s\p{L}]/u.test(chars[i])) i++;
  // The verse must not end inside a word.
  if (i < chars.length && /\p{L}/u.test(chars[i])) return null;
  return chars.slice(0, i).join("").trim();
}

/** Curly quotes to straight, collapse whitespace, trim. */
export function tidyVerse(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export type Step = "a" | "b" | "c";
export type RebuiltVerse = { text: string; step: Step };

/**
 * Rebuild a chapter the previous file numbered differently. For each standard
 * verse position i, with the aruljohn verse A and the scrollmapper verse S
 * (title removed), the first of these that succeeds:
 *  a. a previous verse at index i, i-1 or i+1, ended by A then by S;
 *  b. two adjacent previous verses joined with a space, ended by A then by S;
 *  c. the aruljohn text itself, when A and S have the same letters.
 * Returns null for a verse none of them covers (the caller reports it).
 */
export function rebuildChapter(previous: string[], arul: string[], scroll: string[]): (RebuiltVerse | null)[] {
  const prev = previous.map(stripFrame);
  return arul.map((a, i) => {
    const s = stripFrame(scroll[i]);
    for (const j of [i, i - 1, i + 1]) {
      if (j < 0 || j >= prev.length) continue;
      const t = verseWithin(prev[j], a) ?? verseWithin(prev[j], s);
      if (t !== null) return { text: tidyVerse(t), step: "a" as const };
    }
    for (let j = i - 2; j <= i; j++) {
      if (j < 0 || j + 1 >= prev.length) continue;
      const joined = prev[j] + " " + prev[j + 1];
      const t = verseWithin(joined, a) ?? verseWithin(joined, s);
      if (t !== null) return { text: tidyVerse(t), step: "b" as const };
    }
    if (letters(a) === letters(s)) return { text: tidyVerse(a), step: "c" as const };
    return null;
  });
}
