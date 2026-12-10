// What the desk's box does with what was typed, as far as words go. Pure, so
// the one decision that may copy a word without a choice is tested.

import { describeFailure, OFFLINE, type Failure } from "./apiError";
import { wordQuery } from "./wordInput";
import type { WordMatch } from "./wordSearch";
import type { Word } from "./wordTypes";

export type WordRoute =
  | { kind: "verse" } // not a word lookup, or no match: today's path
  | { kind: "copy"; word: Word }
  | { kind: "list"; query: string; matches: WordMatch[] }
  | { kind: "missing"; id: string } // Strong's number not in the data
  | { kind: "notReady"; strongs: boolean }; // words not loaded

export type WordLookup = {
  search: (s: string) => { matches: WordMatch[]; exact: Word | null } | null;
  byId: (id: string) => Word | null;
  ready: boolean;
};

export function wordRoute(input: string, words: WordLookup): WordRoute {
  const wq = wordQuery(input);
  if (!wq) return { kind: "verse" };
  if (wq.kind === "strongs") {
    const word = words.byId(wq.id);
    if (word) return { kind: "copy", word };
    return words.ready ? { kind: "missing", id: wq.id } : { kind: "notReady", strongs: true };
  }
  const found = words.search(wq.text);
  if (!found) return { kind: "notReady", strongs: false };
  if (found.exact) return { kind: "copy", word: found.exact };
  if (found.matches.length) return { kind: "list", query: wq.text, matches: found.matches };
  return { kind: "verse" };
}

/**
 * A Strong's number typed before the words are loaded: what to tell the
 * operator, and whether to (re)start the load. Still loading is not a broken
 * connection, and a refusal for the PIN is the device being locked.
 */
export function wordsNotLoaded(state: "loading" | "ready" | "failed", status: number | null | undefined): { retry: boolean; failure: Failure } {
  if (state === "loading") return { retry: true, failure: { kind: "unknown", message: "Loading the words — try again in a moment" } };
  if (status === 401) return { retry: false, failure: describeFailure(401) };
  return { retry: true, failure: OFFLINE };
}
