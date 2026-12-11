import type { Word, WordLang } from "./wordTypes";
import type { VerseWord } from "./verseWords";

/** The parts of Strong's entry as readable text (`after`: what the source prints after the usage, "Compare G5368."): cross-references as "G1380" / "H7306",
 *  Greek words in Greek, no markup, no editing notes. Whitespace may still be ragged. */
export type EntryParts = { derivation: string; definition: string; usage: string; after?: string };

/** `derivation` is the source's derivation element (Greek strongs_derivation,
 *  Hebrew source): never shown in `meaning`, only read to tell where the definition starts.
 *  `pron` is Strong's pronunciation ("" when the source has none). `entry` carries the
 *  the whole of Strong's text in parts, which `meaning` is cut from. */
export type RawEntry = {
  id: string; lang: WordLang; script: string; translit: string; meaning: string; kjv: string;
  derivation?: string; pron?: string; entry?: EntryParts;
};

const ACCENTS = /[̀́̂͂]/g;

/** Strong's Greek transliteration without accents; long-vowel macrons stay. */
export function postedGreek(strongsTranslit: string): string {
  return strongsTranslit.normalize("NFD").replace(ACCENTS, "").normalize("NFC");
}

/** Collapse whitespace and trim; nothing else is touched. */
export function tidy(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Brackets `text` opens and leaves open. */
function openBrackets(text: string): number {
  let depth = 0;
  for (const ch of text) {
    if (ch === "(") depth++;
    else if (ch === ")" && depth > 0) depth--;
  }
  return depth;
}

/** Index just past the `count`-th ")" that closes a bracket opened before `text`, or -1. */
function pastUnmatchedClose(text: string, count: number): number {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") {
      if (depth > 0) depth--;
      else if (--count === 0) return i + 1;
    }
  }
  return -1;
}

/** Index just past the first ";" outside brackets, or the end. */
function pastClause(text: string): number {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && depth > 0) depth--;
    else if (text[i] === ";" && depth === 0) return i + 1;
  }
  return text.length;
}

const trimLead = (s: string) => s.replace(/^[\s;,.:]+/, "");
// How a derivation clause opens. A definition never starts this way.
const DERIVATION_CLAUSE = /^(?:compare\b|corresponding to\b|and \d|of the same meaning\b)/i;
// How a derivation's bracketed aside opens, when the source split it off whole.
const DERIVATION_ASIDE = /^(?:akin|probably|perhaps|apparently)\b/i;
// After a derivation's bracket closes, what still belongs to it: the gloss of
// the word it names, e.g. "(to bring tidings);", or a further clause such as
// "and 3778 ...;", "as adverb;" or "with enclitic of source;".
const DERIVATION_TAIL = /^(?:\([^()]*\)\s*;|and\b|as adverb\b|with enclitic\b)/i;

/**
 * The definition as Strong's printed it, without what the source's split left
 * on it: the end of a bracket (and its clause) that the derivation opened, a
 * derivation clause carried over, a ":--" KJV-usage tail, leading dashes and
 * stray braces. Only removes; never rewords or reorders.
 */
export function cleanMeaning(meaning: string, derivation = ""): string {
  let s = tidy(meaning).replace(/[{}]/g, "").replace(/:--.*$/, "");
  s = trimLead(s.replace(/^\s*-+/, ""));
  const open = openBrackets(derivation) || (DERIVATION_ASIDE.test(s) ? 1 : 0);
  const at = open > 0 ? pastUnmatchedClose(s, open) : -1;
  if (at >= 0) {
    s = trimLead(s.slice(at));
    if (DERIVATION_TAIL.test(s)) s = trimLead(s.slice(pastClause(s)));
  }
  while (DERIVATION_CLAUSE.test(s)) s = trimLead(s.slice(pastClause(s)));
  return tidy(s);
}

/**
 * Strong's entry as one line: derivation, definition, then ": - " and the KJV usage.
 * Only joins: the parts' words are the source's, whitespace collapsed, a ":--" in front of
 * the usage dropped and the first letter capitalised.
 */
export function composeEntry(parts: { derivation: string; definition: string; usage: string; after?: string }): string {
  // A few Hebrew derivations open with a stray "; " or "' " where the source dropped the word before it.
  const derivation = tidy(parts.derivation).replace(/^[;,.:']+\s*/, "");
  const definition = tidy(parts.definition);
  const usage = tidy(parts.usage).replace(/^(?::--|:-)\s*/, "");
  let head: string;
  if (derivation && definition) head = `${derivation}${/[;.:,]$/.test(derivation) ? "" : ";"} ${definition}`;
  else if (derivation) head = usage ? derivation.replace(/;$/, "") : derivation;
  else head = definition;
  let text: string;
  if (!head) text = usage;
  else if (!usage) text = head;
  else text = `${head.replace(/[:;,]$/, "")}: - ${usage}`;
  const after = tidy(parts.after ?? "");
  if (after) text = text ? `${text} ${after}` : after;
  return text.replace(/^[a-z]/, (c) => c.toUpperCase());
}

function normaliseId(id: string): string {
  const m = /^([GH])0*(\d+)/i.exec(id.trim());
  return m ? `${m[1].toUpperCase()}${m[2]}` : id.trim();
}

const idOrder = (id: string) => [id[0], Number(id.slice(1))] as const;

export function buildWords(raw: RawEntry[], hebrewTranslit: Record<string, string>, counts: Record<string, number>): Word[] {
  const words: Word[] = [];
  for (const r of raw) {
    const id = normaliseId(r.id);
    const kjv = tidy(r.kjv);
    const meaning = cleanMeaning(r.meaning, r.derivation) || cleanMeaning(kjv);
    if (!meaning) continue;
    const strongs = tidy(r.translit);
    const translit = r.lang === "Greek" ? postedGreek(strongs) : hebrewTranslit[id] || strongs;
    const entry = composeEntry(r.entry ?? { derivation: r.derivation ?? "", definition: r.meaning, usage: kjv });
    words.push({ id, lang: r.lang, script: tidy(r.script), translit, strongs, meaning, kjv, count: counts[id] ?? 0, pron: tidy(r.pron ?? ""), entry });
  }
  return words.sort((a, b) => {
    const [la, na] = idOrder(a.id);
    const [lb, nb] = idOrder(b.id);
    return la === lb ? na - nb : la < lb ? -1 : 1;
  });
}

/** Words too common to be worth listing in a verse: the article, "and" (kai), "but/and" (de), the Hebrew object marker. */
export const SKIP_IN_VERSE: ReadonlySet<string> = new Set(["G3588", "G2532", "G1161", "H853"]);

const EDGE = /^[\s.:"'\u2018\u2019\u201C\u201D\u00BF\u2014\u2013-]+|[\s.:"'\u2018\u2019\u201C\u201D\u00BF\u2014\u2013-]+$/g;

/**
 * A source gloss as plain words for the screen: the source's {markers}, brackets
 * and stray marks (? ! , ; and the inverted ?) removed, "/" (its prefix
 * separator) as a space, the abbreviations "obj." "pl." "sg.", full stops and a leading verse
 * number ("15 Lord", where the source marks a verse inside the word) dropped, and dashes and quote marks trimmed from the ends.
 * An apostrophe inside a word stays.
 */
export function cleanGloss(raw: string): string {
  const text = raw.replace(/\{[^}]*\}/g, "").replace(/[[\]<>]/g, "").replace(/\//g, " ").replace(/[\u00BF?!,;\u2018]/g, "");
  // The source's abbreviations ("obj." for the object marker, "pl." for a plural "you") are not words; other full stops go too.
  return tidy(text.replace(/\b(?:obj|pl|sg)\.(?=\s|$)/g, "").replace(/\./g, "")).replace(/^\d+\s+/, "").replace(EDGE, "");
}

/** One source row → a verse word, or null when the row is not a word we list. */
export function verseWordOf(
  row: { gloss: string; strongs: string; lemma?: string },
  known: ReadonlySet<string>,
  byScript?: (lemma: string, lang: "G" | "H") => string | null,
): VerseWord | null {
  const m = /^([GH])0*(\d+)/.exec(row.strongs);
  if (!m) return null;
  // A number words.json lacks (STEPBible's extended numbers) is found by the word's dictionary form.
  const id = known.has(`${m[1]}${m[2]}`) ? `${m[1]}${m[2]}` : row.lemma ? byScript?.(row.lemma, m[1] as "G" | "H") : null;
  if (!id || SKIP_IN_VERSE.has(id) || !known.has(id)) return null;
  const gloss = cleanGloss(row.gloss);
  return gloss ? [gloss, id] : null;
}

/**
 * Where the KJV's note after an epistle starts in the source rows of a book's
 * last verse ("Written to the Romans from Corinthus, and sent by Phebe..."), or
 * rows.length when there is none. The note is not scripture; the source gives it
 * as words of the last verse, in the KJV's Greek only (edition "K"), as "πρός
 * <the readers> ... ἐγράφη ..." ("to ... it was written"). So it is the first row
 * of πρός (G4314) from which every row to the end is edition K, and one of
 * them is ἐγράφη (G1125).
 */
export function subscriptionStart(rows: { edition: string; strongs: string }[]): number {
  const is = (strongs: string, n: number) => new RegExp(`^G0*${n}(?!\\d)`).test(strongs);
  for (let i = 0; i < rows.length; i++) {
    if (!is(rows[i].strongs, 4314)) continue;
    const tail = rows.slice(i);
    if (tail.every((r) => r.edition === "K") && tail.some((r) => is(r.strongs, 1125))) return i;
  }
  return rows.length;
}

/** Drop repeats of an id within a verse, keeping the first. */
export function uniqueWords(words: VerseWord[]): VerseWord[] {
  const seen = new Set<string>();
  return words.filter(([, id]) => !seen.has(id) && !!seen.add(id));
}
