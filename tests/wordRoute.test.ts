import { describe, it, expect } from "vitest";
import words from "../src/data/words.json";
import aliases from "../src/data/wordAliases.json";
import type { Word } from "../src/lib/wordTypes";
import { buildWordIndex, searchWords, wordById } from "../src/lib/wordSearch";
import { wordRoute, wordsNotLoaded } from "../src/lib/wordRoute";
import { OFFLINE } from "../src/lib/apiError";

const index = buildWordIndex(words as Word[], aliases);
const ready = { search: (s: string) => searchWords(index, s), byId: (id: string) => wordById(index, id), ready: true };
const notReady = { search: () => null, byId: () => null, ready: false };
const route = (input: string) => wordRoute(input, ready);
const copied = (input: string) => {
  const r = route(input);
  return r.kind === "copy" ? r.word.id : r.kind;
};

describe("wordRoute", () => {
  it("copies a word an alias names", () => {
    expect(copied("agape")).toBe("G26");
    expect(copied("ruach")).toBe("H7307");
    // "doonamiss" folds to "dunamis", an alias.
    expect(copied("doonamiss")).toBe("G1411");
  });
  it("lists a real word that is not an alias, with that word first", () => {
    const r = route("katallage");
    expect(r.kind).toBe("list");
    if (r.kind === "list") expect(r.matches[0]).toMatchObject({ rank: "exact", word: { id: "G2643" } });
  });
  it("lists, and never copies, an English word", () => {
    for (const input of ["here", "evil", "time", "peter", "hi", "team", "goal"]) {
      const r = route(input);
      expect(r.kind, input).toBe("list");
      if (r.kind === "list") {
        expect(r.query).toBe(input);
        expect(r.matches.length).toBeGreaterThan(0);
      }
    }
  });
  it("lists a spelling with several close matches", () => {
    expect(route("shekinah").kind).toBe("list");
  });
  it("copies a word by its Strong's number, and says when there is none", () => {
    expect(copied("G26")).toBe("G26");
    expect(route("G99999")).toEqual({ kind: "verse" });
    expect(route("G9999")).toEqual({ kind: "missing", id: "G9999" });
  });
  it("leaves references, translations, descriptions and words with no match to the verse lookup", () => {
    for (const input of ["john", "rom 8 28", "1cor", "amp", "walk on snakes", "covenant"]) expect(route(input), input).toEqual({ kind: "verse" });
  });
  it("says when the words are not loaded", () => {
    expect(wordRoute("agape", notReady)).toEqual({ kind: "notReady", strongs: false });
    expect(wordRoute("G26", notReady)).toEqual({ kind: "notReady", strongs: true });
    expect(wordRoute("john", notReady)).toEqual({ kind: "verse" });
  });
});

describe("wordsNotLoaded", () => {
  it("asks for a moment while the words are still loading, and starts them", () => {
    expect(wordsNotLoaded("loading", null)).toEqual({ retry: true, failure: { kind: "unknown", message: "Loading the words — try again in a moment" } });
  });
  it("treats a refusal for the PIN as the device being locked", () => {
    const r = wordsNotLoaded("failed", 401);
    expect(r.failure.kind).toBe("locked");
    expect(r.retry).toBe(false);
  });
  it("tries again and says the connection failed otherwise", () => {
    expect(wordsNotLoaded("failed", null)).toEqual({ retry: true, failure: OFFLINE });
    expect(wordsNotLoaded("failed", 500)).toEqual({ retry: true, failure: OFFLINE });
  });
});
