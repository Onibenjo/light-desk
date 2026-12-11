import { describe, it, expect } from "vitest";
import { panelRows, panelPage, verseSpan, stepVerse, verseLabel } from "../src/lib/versePanel";
import type { Word } from "../src/lib/wordTypes";

const word = (id: string): Word => ({ id, lang: "Greek", script: "x", translit: id, strongs: id, meaning: "m", kjv: "", pron: "", entry: "m", count: 1 });
const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ gloss: `g${i + 1}`, word: word(`G${i + 1}`) }));

describe("panelRows", () => {
  it("keeps order, attaches each word, and drops an id that is not found", () => {
    const known = new Map([["G1", word("G1")], ["G3", word("G3")]]);
    const out = panelRows([["a", "G1"], ["b", "G2"], ["c", "G3"]], (id) => known.get(id) ?? null);
    expect(out.map((r) => [r.gloss, r.word.id])).toEqual([["a", "G1"], ["c", "G3"]]);
  });
});

describe("panelPage", () => {
  it("pages by nine and wraps", () => {
    const all = rows(20);
    const p0 = panelPage(all, 0);
    expect(p0.pages).toBe(3);
    expect(p0.rows.map((r) => r.gloss)).toEqual(all.slice(0, 9).map((r) => r.gloss));
    expect(panelPage(all, 2).rows).toHaveLength(2);
    expect(panelPage(all, 3)).toMatchObject({ page: 0, pages: 3 });
    expect(panelPage([], 4)).toEqual({ rows: [], page: 0, pages: 0 });
  });
});

describe("verseSpan and stepVerse", () => {
  it("reads the verses a result covers", () => {
    expect(verseSpan({ verseStart: 16, verseEnd: 18 }, 36)).toEqual({ first: 16, last: 18 });
    expect(verseSpan({ verseStart: 0, verseEnd: 0 }, 6)).toEqual({ first: 1, last: 6 });
    expect(verseSpan({ verseStart: 5, verseEnd: 5 }, 30)).toEqual({ first: 5, last: 5 });
  });
  it("steps within the span and never wraps", () => {
    const span = { first: 16, last: 18 };
    expect(stepVerse(16, 1, span)).toBe(17);
    expect(stepVerse(18, 1, span)).toBe(18);
    expect(stepVerse(16, -1, span)).toBe(16);
  });
});

describe("verseSpan of an empty chapter", () => {
  it("never ends before it starts", () => expect(verseSpan({ verseStart: 0, verseEnd: 0 }, 0)).toEqual({ first: 1, last: 1 }));
});

describe("verseLabel", () => {
  it("is one verse", () => expect(verseLabel("John", 3, 16)).toBe("John 3:16"));
});
