import { describe, it, expect } from "vitest";
import data from "../src/data/verseWords.json";
import kjv from "../src/data/kjv.json";
import words from "../src/data/words.json";
import { BOOKS } from "../src/lib/books";
import { wordsOfVerse, type VerseWords } from "../src/lib/verseWords";

const V = data as VerseWords;
const book = (name: string) => BOOKS.findIndex((b) => b.name === name);
const ids = (name: string, c: number, v: number) => wordsOfVerse(V, book(name), c, v).map(([, id]) => id);
const known = new Set((words as { id: string }[]).map((w) => w.id));

describe("verseWords.json", () => {
  it("has the words of well-known verses, in order", () => {
    expect(ids("Genesis", 1, 1).slice(0, 3)).toEqual(["H7225", "H1254", "H430"]);
    expect(ids("John", 3, 16)).toEqual(expect.arrayContaining(["G25", "G2316", "G2889"]));
    expect(ids("Psalms", 23, 1)).toContain("H7462");
  });
  it("keeps words STEPBible numbers differently, by their dictionary form", () => {
    expect(ids("Romans", 8, 28)).toContain("G1492"); // "We know": G6063 in the source
    expect(ids("John", 3, 2)).toContain("G1492");
  });
  it("uses English verse numbering", () => {
    expect(ids("Psalms", 51, 1)).toContain("H2603"); // "Have mercy": 51:3 in Hebrew
  });
  it("has the verses the KJV has and the modern Greek text omits", () => {
    expect(ids("Acts", 8, 37).length).toBeGreaterThan(0);
    expect(ids("Matthew", 17, 21).length).toBeGreaterThan(0);
  });
  it("covers the KJV", () => {
    let total = 0, missing = 0;
    (kjv as string[][][]).forEach((chapters, b) => chapters.forEach((verses, c) => verses.forEach((_, v) => { total++; if (wordsOfVerse(V, b, c + 1, v + 1).length === 0) missing++; })));
    expect(missing / total).toBeLessThan(0.002);
  });
  it("lists only words the desk has, never the skipped ones, never twice in a verse", () => {
    const skipped = ["G3588", "G2532", "G1161", "H853"];
    const bad: string[] = []; // collected, not expect()ed per word: there are over half a million
    V.forEach((chapters, b) => chapters.forEach((verses, c) => verses.forEach((list, v) => {
      const seen = new Set<string>();
      for (const [gloss, id] of list) {
        if (!known.has(id) || skipped.includes(id) || gloss.length === 0 || seen.has(id)) bad.push(`${BOOKS[b].name} ${c + 1}:${v + 1} ${id}`);
        seen.add(id);
      }
    })));
    expect(bad.slice(0, 10)).toEqual([]);
  });
  it("has glosses that are plain words, with no source marks", () => {
    const bad: string[] = [];
    V.forEach((chapters, b) => chapters.forEach((verses, c) => verses.forEach((list, v) => {
      for (const [gloss, id] of list) {
        if (!/^[\p{L}\p{N} '\u2019()-]+$/u.test(gloss) || /^[ '\u2019-]|[ '\u2019-]$/.test(gloss)) bad.push(`${BOOKS[b].name} ${c + 1}:${v + 1} ${id} ${JSON.stringify(gloss)}`);
      }
    })));
    expect(bad.slice(0, 10)).toEqual([]);
  });
  it("does not match a name to a different word that only looks like it", () => {
    expect(ids("Acts", 20, 4)).not.toContain("G4450"); // Pyrrhus is not fire-like
  });
  it("answers [] for a verse that does not exist", () => {
    expect(wordsOfVerse(V, book("John"), 3, 99)).toEqual([]);
    expect(wordsOfVerse(V, 99, 1, 1)).toEqual([]);
  });
});
