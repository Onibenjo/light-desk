import type { Word, WordLang } from "./wordTypes";

/** `derivation` is the source's derivation element (Greek strongs_derivation,
 *  Hebrew source): never shown, only read to tell where the definition starts. */
export type RawEntry = { id: string; lang: WordLang; script: string; translit: string; meaning: string; kjv: string; derivation?: string };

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
    words.push({ id, lang: r.lang, script: tidy(r.script), translit, strongs, meaning, kjv, count: counts[id] ?? 0 });
  }
  return words.sort((a, b) => {
    const [la, na] = idOrder(a.id);
    const [lb, nb] = idOrder(b.id);
    return la === lb ? na - nb : la < lb ? -1 : 1;
  });
}
