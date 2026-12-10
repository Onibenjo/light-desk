import { describe, it, expect } from "vitest";
import { normalizeWord, buildWordIndex, searchWords, wordById } from "../src/lib/wordSearch";
import type { Word } from "../src/lib/wordTypes";

const w = (id: string, translit: string, over: Partial<Word> = {}): Word => ({ id, lang: id[0] === "G" ? "Greek" : "Hebrew", script: "x", translit, strongs: translit, meaning: "m", kjv: "", count: 0, ...over });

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
  it("finds a lone exact match", () => {
    const r = searchWords(index, "agape");
    expect(r.exact?.id).toBe("G26");
    expect(r.matches[0]).toMatchObject({ rank: "exact" });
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

describe("searchWords with English words", () => {
  // "logos" and "rea" stand in for KJV words; "dunamis" is an alias.
  const english = buildWordIndex(WORDS, { dunamis: "G1411", rea: "H7453" }, ["logos", "rea", "dunamis", "agape"].map(normalizeWord));
  it("never gives a lone match for an English word, but still lists it", () => {
    const r = searchWords(english, "logos");
    expect(r.exact).toBeNull();
    expect(r.matches[0]).toMatchObject({ rank: "exact" });
    expect(r.matches[0].word.id).toBe("G3056");
  });
  it("folds the spelling before checking", () => {
    expect(searchWords(english, "Agápē").exact).toBeNull();
    expect(searchWords(english, "Agápē").matches.map((m) => m.word.id)).toContain("G26");
  });
  it("still lets an alias copy", () => {
    expect(searchWords(english, "rea").exact?.id).toBe("H7453");
    expect(searchWords(english, "doonamis").exact?.id).toBe("G1411");
  });
  it("leaves a word that is not English alone", () => {
    expect(searchWords(english, "ruach").exact?.id).toBe("H7307");
  });
});

describe("wordById", () => {
  it("accepts sloppy ids", () => {
    expect(wordById(index, "g26")?.id).toBe("G26");
    expect(wordById(index, "G0026")?.id).toBe("G26");
    expect(wordById(index, "G99999")).toBeNull();
  });
});
