import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WordCandidates } from "../src/app/WordCandidates";
import type { Word } from "../src/lib/wordTypes";
import type { WordMatch } from "../src/lib/wordSearch";

const word = (over: Partial<Word>): Word => ({ id: "G1411", lang: "Greek", script: "δύναμις", translit: "dynamis", strongs: "dunamis", meaning: "force", kjv: "", pron: "", entry: "m", count: 119, ...over });
const matches: WordMatch[] = [
  { word: word({}), rank: "close" },
  { word: word({ id: "G1410", script: "δύναμαι", translit: "dynamai", meaning: "to be able" }), rank: "close" },
];

const render = (m: WordMatch[] = matches) =>
  renderToStaticMarkup(<WordCandidates query="doonamis" matches={m} onPick={() => {}} onSearchVerses={() => {}} />);
const text = (html: string) => html.replace(/<[^>]+>/g, "\n").replace(/\n+/g, "\n");

describe("the word candidates", () => {
  it("numbers the rows and shows what tells the words apart", () => {
    const t = text(render());
    expect(t).toContain("1\ndynamis");
    expect(t).toContain("2\ndynamai");
    for (const s of ["δύναμις", "δύναμαι", "Greek", "force", "to be able"]) expect(t).toContain(s);
  });

  it("ends with a way back to the verses, on 0", () => {
    const t = text(render());
    expect(t).toContain("Search verses for “doonamis” instead");
    expect(t).toContain("0");
    expect(t.indexOf("to be able")).toBeLessThan(t.indexOf("Search verses"));
  });

  it("marks a word found through its English, and only that word", () => {
    const t = text(render([{ word: word({ id: "G1391", translit: "doxa" }), rank: "english", english: { word: "glory", count: 146 } }, ...matches]));
    expect(t).toContain("English “glory” · 146×");
    expect(t.split("English “")).toHaveLength(2);
    expect(text(render())).not.toContain("English “");
  });

  it("cuts a long meaning", () => {
    const t = text(render([{ word: word({ meaning: "x".repeat(200) }), rank: "close" }]));
    expect(t).toContain("x".repeat(79) + "…");
    expect(t).not.toContain("x".repeat(100));
  });
});
