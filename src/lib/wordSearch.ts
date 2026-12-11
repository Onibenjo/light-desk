// Finding a Greek or Hebrew word from a spelling typed by ear.
//
// The operator hears "roo-akh" or "doonamis" and types what they heard, so
// spellings are folded to a rough sound (see normalizeWord) before comparing.
// A pasted Greek or Hebrew word is matched against the script itself, marks
// or not. Pure and browser-safe: it runs on every lookup over all the words.

import type { Word } from "./wordTypes";
import { kjvForms, type EnglishIndex } from "./englishWords";

/** "english": found through the English the word stands for, not its spelling. */
export type WordRank = "english" | "exact" | "prefix" | "close";
export type EnglishHit = { word: string; count: number };
export type WordMatch = { word: Word; rank: WordRank; english?: EnglishHit };

export const WORD_LIMIT = 9;

const RANKS: Record<WordRank, number> = { english: 0, exact: 1, prefix: 2, close: 3 };
const MIN_PREFIX = 3;
const NON_LATIN = /[\p{Script=Greek}\p{Script=Hebrew}]/u;

type Key = { text: string; word: Word };
type Keys = { sound: Key[]; script: Key[] };
/** English word → the words it stands for, most-used first, each with its count. */
type English = Map<string, { word: Word; count: number }[]>;
export type WordIndex = { keys: Keys; byId: Map<string, Word>; pinned: Map<string, Word>; english: English };

const stripMarks = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "");

/** Rough sound of a Latin spelling: a-z only, with sound-alikes folded together. */
export function normalizeWord(s: string): string {
  return stripMarks(s.toLowerCase())
    .replace(/[^a-z]/g, "")
    .replace(/oo/g, "u")
    .replace(/kh/g, "h")
    .replace(/ch/g, "h")
    .replace(/ph/g, "f")
    .replace(/tz/g, "ts")
    .replace(/c/g, "k")
    .replace(/w/g, "v")
    .replace(/(.)\1+/g, "$1");
}

const scriptKey = (s: string) => stripMarks(s.toLowerCase()).replace(/[^\p{L}]/gu, "");

export function buildWordIndex(words: Word[], aliases: Record<string, string>, englishIndex: EnglishIndex = {}): WordIndex {
  const byId = new Map(words.map((w) => [w.id, w]));
  const sound: Key[] = [];
  const script: Key[] = [];
  const pinned = new Map<string, Word>();
  for (const word of words) {
    const seen = new Set<string>();
    for (const raw of [word.translit, word.strongs]) {
      const text = normalizeWord(raw);
      if (text && !seen.has(text)) {
        seen.add(text);
        sound.push({ text, word });
      }
    }
    const s = scriptKey(word.script);
    if (s) script.push({ text: s, word });
  }
  for (const [spelling, id] of Object.entries(aliases)) {
    const word = byId.get(id);
    const text = normalizeWord(spelling);
    if (word && text) {
      sound.push({ text, word });
      pinned.set(text, word);
    }
  }
  const english: English = new Map();
  for (const [text, pairs] of Object.entries(englishIndex)) {
    const found = pairs.flatMap(([id, count]) => {
      const word = byId.get(id);
      return word ? [{ word, count }] : [];
    });
    if (found.length) english.set(text, found);
  }
  return { keys: { sound, script }, byId, pinned, english };
}

export function wordById(index: WordIndex, id: string): Word | null {
  const m = /^\s*([gh])0*(\d+)\s*$/i.exec(id);
  return m ? (index.byId.get(m[1].toUpperCase() + m[2]) ?? null) : null;
}

// Two rows reused across calls: the search runs this against every key.
let prev = new Int32Array(32);
let row = new Int32Array(32);

/**
 * Whether the edit distance between a and b is at most `max`. Only cells
 * within `max` of the diagonal can stay within `max`, so only those are worked
 * out; the rest count as max + 1.
 */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  if (prev.length <= b.length + 1) {
    prev = new Int32Array(b.length * 2 + 2);
    row = new Int32Array(b.length * 2 + 2);
  }
  const over = max + 1;
  for (let j = 0; j <= b.length; j++) prev[j] = j <= max ? j : over;
  for (let i = 1; i <= a.length; i++) {
    const from = Math.max(1, i - max);
    const to = Math.min(b.length, i + max);
    row[from - 1] = from === 1 && i <= max ? i : over;
    if (to < b.length) row[to + 1] = over;
    let least = row[from - 1];
    const ca = a.charCodeAt(i - 1);
    for (let j = from; j <= to; j++) {
      const v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (ca === b.charCodeAt(j - 1) ? 0 : 1), over);
      row[j] = v;
      if (v < least) least = v;
    }
    if (least > max) return false;
    [prev, row] = [row, prev];
  }
  return prev[b.length] <= max;
}

function rankOf(input: string, key: string): WordRank | null {
  if (key === input) return "exact";
  if (input.length >= MIN_PREFIX && key.startsWith(input)) return "prefix";
  return within(input, key, input.length <= 5 ? 1 : 2) ? "close" : null;
}

/** The English key typed, or the KJV form it folds to, with the words it stands for. */
function englishOf(index: WordIndex, input: string): { word: string; found: { word: Word; count: number }[] } | null {
  if (!index.english.size) return null;
  const typed = input.toLowerCase().replace(/[^a-z]/g, "");
  for (const word of [typed, ...kjvForms(typed)]) {
    const found = index.english.get(word);
    if (found) return { word, found };
  }
  return null;
}

export function searchWords(
  index: WordIndex,
  input: string,
  limit: number = WORD_LIMIT,
): { matches: WordMatch[]; exact: Word | null } {
  const none = { matches: [], exact: null };
  const inScript = NON_LATIN.test(input);
  const query = inScript ? scriptKey(input) : normalizeWord(input);
  if (query.length < (inScript ? 1 : 2)) return none;

  const best = new Map<Word, WordRank>();
  for (const key of inScript ? index.keys.script : index.keys.sound) {
    const rank = inScript ? (key.text === query ? "exact" : null) : rankOf(query, key.text);
    if (!rank) continue;
    const have = best.get(key.word);
    if (!have || RANKS[rank] < RANKS[have]) best.set(key.word, rank);
  }

  const matches: WordMatch[] = [...best].map(([word, rank]) => ({ word, rank }));
  matches.sort(
    (a, b) =>
      RANKS[a.rank] - RANKS[b.rank] ||
      b.word.count - a.word.count ||
      (a.word.id < b.word.id ? -1 : a.word.id > b.word.id ? 1 : 0),
  );
  // The words the English stands for go ahead of the spelling matches.
  const english = inScript ? null : englishOf(index, input);
  if (english) {
    const hits = english.found.map(({ word, count }) => ({ word, rank: "english" as const, english: { word: english.word, count } }));
    const listed = new Set(hits.map((h) => h.word));
    matches.splice(0, matches.length, ...hits, ...matches.filter((m) => !listed.has(m.word)));
  }
  // An alias pins the word people mean when several share the spelling.
  const pin = inScript ? undefined : index.pinned.get(query);
  if (pin) {
    const at = matches.findIndex((m) => m.word === pin);
    const hit = at >= 0 ? matches[at].english : undefined;
    if (at >= 0) matches.splice(at, 1);
    matches.unshift(hit ? { word: pin, rank: "exact", english: hit } : { word: pin, rank: "exact" });
    return { matches: matches.slice(0, limit), exact: pin };
  }
  // A typed spelling copies only through an alias: a lone exact spelling can
  // still be an everyday English word ("hi", "time"), so it heads the list
  // instead. A word pasted in its own script cannot be mistaken that way.
  const exacts = inScript ? matches.filter((m) => m.rank === "exact") : [];
  return { matches: matches.slice(0, limit), exact: exacts.length === 1 ? exacts[0].word : null };
}
