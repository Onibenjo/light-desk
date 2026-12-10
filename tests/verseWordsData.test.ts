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
  it("has the last verse of chapters kjv.json numbers short", () => {
    for (const [name, c, v] of [["Matthew", 2, 23], ["Matthew", 22, 46], ["Matthew", 26, 75], ["Mark", 4, 41], ["Mark", 7, 37], ["Mark", 8, 38]] as const) {
      expect(ids(name, c, v).length, `${name} ${c}:${v}`).toBeGreaterThan(0);
    }
    expect(ids("Matthew", 2, 23)).toContain("G3480"); // Ναζωραῖος, "a Nazarene"
  });
  // The allow-list records a known defect in kjv.json, tracked separately: in these
  // chapters it departs from the standard KJV verse numbering that verseWords.json follows.
  it("numbers every chapter's verses as kjv.json does, apart from its known defects", () => {
    const KJV_JSON_DEFECTS: Record<string, [verseWords: number, kjvJson: number]> = {
      "1 Samuel 20": [42, 43],
      "1 Kings 22": [53, 54],
      "Matthew 2": [23, 22],
      "Matthew 22": [46, 45],
      "Matthew 26": [75, 74],
      "Mark 4": [41, 40],
      "Mark 7": [37, 36],
      "Mark 8": [38, 37],
      "3 John 1": [14, 15],
      "Revelation 12": [17, 18],
    };
    const K = kjv as string[][][];
    expect(V.length).toBe(K.length);
    const differ: Record<string, [number, number]> = {};
    K.forEach((chapters, b) => {
      expect(V[b].length, BOOKS[b].name).toBe(chapters.length);
      chapters.forEach((verses, c) => {
        if (V[b][c].length !== verses.length) differ[`${BOOKS[b].name} ${c + 1}`] = [V[b][c].length, verses.length];
      });
    });
    expect(differ).toEqual(KJV_JSON_DEFECTS);
  });
  it("has words for every verse, apart from a few", () => {
    // Verses whose every word is one the panel leaves out. None today: the build of
    // 2026-12-10 printed "31102 verses with words, 0 verses with none".
    const NO_WORDS: string[] = [];
    const empty: string[] = [];
    V.forEach((chapters, b) => chapters.forEach((verses, c) => verses.forEach((list, v) => { if (list.length === 0) empty.push(`${BOOKS[b].name} ${c + 1}:${v + 1}`); })));
    expect(empty).toEqual(NO_WORDS);
  });
  it("leaves out the subscriptions the KJV prints after the epistles", () => {
    expect(ids("Romans", 16, 27)).not.toContain("G5402"); // Phoebe
    expect(ids("Romans", 16, 27)).not.toContain("G2882"); // Corinth
    expect(ids("Romans", 16, 27)).toContain("G281"); // the verse's own "Amen" stays
    expect(ids("2 Corinthians", 13, 14)).not.toContain("G5103"); // Titus
    expect(ids("2 Corinthians", 13, 14)).not.toContain("G3065"); // Luke
    expect(ids("Hebrews", 13, 25)).not.toContain("G2482"); // Italy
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
