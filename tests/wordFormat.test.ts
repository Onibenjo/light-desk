import { describe, it, expect } from "vitest";
import { wordHeader, wordLabel, wordParts, wordOnly, cardCopy } from "../src/lib/wordFormat";
import type { Word } from "../src/lib/wordTypes";

const doxa: Word = {
  id: "G1391", lang: "Greek", script: "δόξα", translit: "doxa", strongs: "dóxa", meaning: "glory (as very apparent)", kjv: "dignity, glory",
  count: 167, pron: "dox'-ah",
  entry: "From the base of G1380; glory (as very apparent), in a wide application (literal or figurative, objective or subjective): - dignity, glory(-ious), honour, praise, worship.",
};
const ruach: Word = { ...doxa, id: "H7307", lang: "Hebrew", script: "רוּחַ", translit: "ruach", pron: "roo'-akh", entry: "From H7306; wind: - air." };

describe("word post", () => {
  it("is the word and its number, how it is written and said, then the entry", () => {
    expect(wordHeader(doxa)).toBe("δόξα G1391\ndoxa\ndox'-ah");
    expect(wordParts(doxa)).toEqual([`δόξα G1391\ndoxa\ndox'-ah\n${doxa.entry}`]);
  });
  it("carries a reference on line 1", () => {
    expect(wordHeader(doxa, "John 1:14")).toBe("δόξα G1391 · John 1:14\ndoxa\ndox'-ah");
  });
  it("leaves line 3 out, with no blank line, when there is no pronunciation", () => {
    expect(wordHeader({ ...doxa, pron: "" })).toBe("δόξα G1391\ndoxa");
    expect(wordParts({ ...doxa, pron: "" })[0]).toBe(`δόξα G1391\ndoxa\n${doxa.entry}`);
  });
  it("has no count line and no language line", () => {
    const t = wordParts(doxa).join("\n");
    expect(t).not.toMatch(/167|Greek|Strong's|\(δόξα\)/);
  });
  it("puts a Hebrew word's script, a space and its id on line 1, nothing else", () => {
    expect(wordParts(ruach)[0].split("\n")[0]).toBe(ruach.script + " " + ruach.id);
    expect(wordHeader(ruach, "Genesis 1:2").split("\n")[0]).toBe(`${ruach.script} ${ruach.id} · Genesis 1:2`);
  });
  it("copies the word only: lines 1 to 3", () => {
    expect(wordOnly(doxa, "John 1:14")).toBe(wordHeader(doxa, "John 1:14"));
    expect(wordOnly(doxa)).toBe("δόξα G1391\ndoxa\ndox'-ah");
  });
  it("labels the log entry", () => {
    expect(wordLabel(doxa)).toBe("doxa · G1391");
  });
  it("splits a long entry into parts, each under the limit, each with the header, nothing lost", () => {
    const long = { ...doxa, entry: Array.from({ length: 60 }, (_, i) => `clause ${i}`).join("; ") };
    const parts = wordParts(long, { max: 200 });
    const head = wordHeader(long) + "\n";
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(200);
      expect(p.startsWith(head)).toBe(true);
    }
    expect(parts.map((p) => p.slice(head.length)).join(" ")).toBe(long.entry);
  });
  it("splits an entry with no spaces rather than exceed the limit", () => {
    const parts = wordParts({ ...doxa, entry: "x".repeat(500) }, { max: 200 });
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(200);
    expect(parts.map((p) => p.split("\n")[3]).join("")).toBe("x".repeat(500));
  });
});

describe("cardCopy", () => {
  const w = { id: "G26", lang: "Greek" as const, script: "ἀγάπη", translit: "agapē", strongs: "agape", meaning: "love", kjv: "", count: 1, pron: "ag-ah'-pay", entry: "From G25; love: - love." };
  it("carries the reference in the whole post, the word only, and the log", () => {
    for (const only of [false, true]) {
      const c = cardCopy(w, { reference: "John 3:16", only });
      expect(c.text.split("\n")[0]).toBe("ἀγάπη G26 · John 3:16");
      expect(c.meta.reference).toBe("John 3:16");
    }
  });
  it("carries none without one", () => {
    for (const only of [false, true]) {
      const c = cardCopy(w, { only });
      expect(c.text).not.toContain("John");
      expect(c.meta).not.toHaveProperty("reference");
    }
  });
  it("keeps the log's meta, and the word-only text is lines 1 to 3", () => {
    const c = cardCopy(w, { reference: "John 3:16", only: true });
    expect(c.text).toBe("ἀγάπη G26 · John 3:16\nagapē\nag-ah'-pay");
    expect(c.meta).toEqual({ strongs: "G26", wordOnly: true, reference: "John 3:16" });
  });
});
