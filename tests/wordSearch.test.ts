import { describe, it, expect } from "vitest";
import { normalizeWord, buildWordIndex, searchWords, wordById } from "../src/lib/wordSearch";
import type { Word } from "../src/lib/wordTypes";

const w = (id: string, translit: string, over: Partial<Word> = {}): Word => ({ id, lang: id[0] === "G" ? "Greek" : "Hebrew", script: "x", translit, strongs: translit, meaning: "m", kjv: "", pron: "", entry: "m", count: 0, ...over });

const WORDS = [
  w("G26", "agapē", { strongs: "agápē", script: "ἀγάπη", count: 116 }),
  w("G25", "agapaō", { strongs: "agapáō", count: 143 }),
  w("G1411", "dynamis", { strongs: "dýnamis", count: 120 }),
  w("H7307", "ruach", { strongs: "rûwach", script: "רוּחַ", count: 378 }),
  w("H7453", "rea", { strongs: "rêaʻ", count: 188 }),
  w("G3056", "logos", { count: 330 }),
  w("G3057", "logchē", { count: 1 }),
  w("G9001", "bara"), w("H1254", "bara", { count: 54 }),
];
const index = buildWordIndex(WORDS, { dunamis: "G1411" });
const ids = (input: string) => searchWords(index, input).matches.map((m) => `${m.word.id}:${m.rank}`);

describe("normalizeWord", () => {
  it("drops case, accents, marks and punctuation", () => {
    expect(normalizeWord(" Agápē, ")).toBe("agape");
    expect(normalizeWord("rêaʻ")).toBe("rea");
  });
  it("folds sound-alikes", () => {
    expect(normalizeWord("Roo-akh")).toBe("ruah");
    expect(normalizeWord("ruach")).toBe("ruah");
    expect(normalizeWord("doonamis")).toBe("dunamis");
    expect(normalizeWord("phileo")).toBe("fileo");
    expect(normalizeWord("tzedek")).toBe("tsedek");
    expect(normalizeWord("charis")).toBe("haris");
    expect(normalizeWord("sabbath")).toBe("sabath");
  });
});

describe("searchWords", () => {
  it("lists a lone exact spelling first, but never copies it without an alias", () => {
    const r = searchWords(index, "agape");
    expect(r.exact).toBeNull();
    expect(r.matches[0]).toMatchObject({ rank: "exact" });
    expect(r.matches[0].word.id).toBe("G26");
  });
  it("copies a lone exact spelling when it is an alias", () => {
    const aliased = buildWordIndex(WORDS, { agape: "G26" });
    expect(searchWords(aliased, "agape").exact?.id).toBe("G26");
    expect(searchWords(aliased, "Agápē").exact?.id).toBe("G26");
  });
  it("ranks exact, then starts-with, then close", () => {
    expect(ids("agape")).toEqual(["G26:exact"]);
    expect(ids("log")).toEqual(["G3056:prefix", "G3057:prefix"]);
  });
  it("breaks ties by how often the word occurs", () => {
    expect(ids("log")[0]).toBe("G3056:prefix");
  });
  it("treats an alias as exact", () => {
    expect(searchWords(index, "doonamis").exact?.id).toBe("G1411");
  });
  it("finds a close spelling without calling it exact", () => {
    const r = searchWords(index, "ruak");
    expect(r.exact).toBeNull();
    expect(r.matches[0].word.id).toBe("H7307");
  });
  it("gives no lone match when two words are exact", () => {
    const r = searchWords(index, "bara");
    expect(r.exact).toBeNull();
    expect(r.matches.map((m) => m.word.id)).toEqual(["H1254", "G9001"]);
  });
  it("lets an alias pick the word when several share a spelling", () => {
    const pinned = buildWordIndex(WORDS, { bara: "G9001" });
    const r = searchWords(pinned, "bara");
    expect(r.exact?.id).toBe("G9001");
    expect(r.matches.map((m) => m.word.id)).toEqual(["G9001", "H1254"]);
  });
  it("finds a word by its pasted script, marks or not", () => {
    // Pasted script is unambiguous: a lone exact match still copies.
    expect(searchWords(index, "ἀγάπη").exact?.id).toBe("G26");
    expect(searchWords(index, "αγαπη").exact?.id).toBe("G26");
    expect(searchWords(index, "רוח").exact?.id).toBe("H7307");
  });
  it("returns nothing for no match or empty input", () => {
    expect(searchWords(index, "zzzzqqq")).toEqual({ matches: [], exact: null });
    expect(searchWords(index, " ")).toEqual({ matches: [], exact: null });
  });
  it("does not prefix-match on fewer than three letters", () => {
    expect(ids("lo")).toEqual([]);
  });
  it("caps the list at nine", () => {
    const many = buildWordIndex(Array.from({ length: 20 }, (_, i) => w(`G${i + 1}`, `kata${"abcdefghijklmnopqrst"[i]}`)), {});
    expect(searchWords(many, "kata").matches).toHaveLength(9);
  });
});

describe("wordById", () => {
  it("accepts sloppy ids", () => {
    expect(wordById(index, "g26")?.id).toBe("G26");
    expect(wordById(index, "G0026")?.id).toBe("G26");
    expect(wordById(index, "G99999")).toBeNull();
  });
});

describe("searchWords by English", () => {
  const more = [
    ...WORDS,
    w("G1391", "doxa", { count: 165 }),
    w("H3519", "kavod", { count: 176 }),
    w("H157", "ahav", { count: 208 }),
    w("G2192", "echō", { count: 708 }),
    w("G1325", "didōmi", { count: 413 }),
    w("G4413", "prōtos", { count: 104 }),
    w("G1412", "dynamoō", { count: 2 }),
  ];
  const english = {
    glory: [["G1391", 146], ["H3519", 113]] as [string, number][],
    loves: [["H157", 33]] as [string, number][],
    love: [["G26", 105]] as [string, number][],
    has: [["G2192", 49]] as [string, number][],
    give: [["G1325", 9]] as [string, number][],
    best: [["G4413", 2]] as [string, number][],
    dunamis: [["G1412", 3], ["G1411", 1]] as [string, number][],
    ghost: [["G9999", 4], ["H7307", 1]] as [string, number][],
    logos: [["G3056", 1]] as [string, number][],
  };
  const en = buildWordIndex(more, { dunamis: "G1411" }, english);
  const first = (input: string) => searchWords(en, input).matches[0];

  it("lists the words an English word stands for first, most-used first, and copies none", () => {
    const r = searchWords(en, "glory");
    expect(r.matches.slice(0, 2).map((m) => `${m.word.id}:${m.rank}`)).toEqual(["G1391:english", "H3519:english"]);
    expect(r.matches[0].english).toEqual({ word: "glory", count: 146 });
    expect(r.exact).toBeNull();
  });

  it("ignores capitals and punctuation around the word", () => {
    for (const input of ["Glory", "GLORY", "glory,", "“glory”"]) expect(first(input).word.id).toBe("G1391");
  });

  it("understands KJV endings, but never folds a word the English has", () => {
    expect(first("loveth").word.id).toBe("H157");
    expect(first("loveth").english?.word).toBe("loves");
    expect(first("hath").word.id).toBe("G2192");
    expect(first("lovest").word.id).toBe("G26");
    expect(first("givest").word.id).toBe("G1325");
    expect(first("best").english).toEqual({ word: "best", count: 2 });
  });

  it("keeps a pinned alias first and lists it once, marked when the English found it too", () => {
    const r = searchWords(en, "dunamis");
    expect(r.exact?.id).toBe("G1411");
    expect(r.matches[0].word.id).toBe("G1411");
    expect(r.matches[0].english).toEqual({ word: "dunamis", count: 1 });
    expect(r.matches[1].word.id).toBe("G1412");
    expect(r.matches.filter((m) => m.word.id === "G1411")).toHaveLength(1);
  });

  it("puts spelling matches after the English ones, without repeating a word", () => {
    const r = searchWords(en, "logos");
    expect(r.matches[0]).toMatchObject({ rank: "english", english: { word: "logos", count: 1 } });
    expect(r.matches[0].word.id).toBe("G3056");
    expect(r.matches.filter((m) => m.word.id === "G3056")).toHaveLength(1);
    expect(r.matches.slice(1).every((m) => m.rank !== "english")).toBe(true);
  });

  it("stops at nine when the English alone fills the list", () => {
    const nine = buildWordIndex(more, {}, { agap: more.slice(0, 9).map((x) => [x.id, 1] as [string, number]) });
    const r = searchWords(nine, "agap");
    expect(r.matches).toHaveLength(9);
    expect(r.matches.every((m) => m.rank === "english")).toBe(true);
  });

  it("drops an English entry for a word the list lacks", () => {
    expect(searchWords(en, "ghost").matches.map((m) => m.word.id)).toEqual(["H7307"]);
  });

  it("skips the English for Greek or Hebrew script, and without English data searches as before", () => {
    const scripted = buildWordIndex(more, {}, { "ἀγάπη": [["G25", 1]] });
    expect(searchWords(scripted, "ἀγάπη").matches.every((m) => m.rank !== "english")).toBe(true);
    for (const input of ["agape", "doonamis", "ruak", "bara", "logos"]) {
      expect(searchWords(buildWordIndex(WORDS, { dunamis: "G1411" }, {}), input)).toEqual(searchWords(index, input));
    }
  });
});
