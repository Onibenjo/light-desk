import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WordsInVerse } from "../src/app/WordsInVerse";
import type { PanelRow } from "../src/lib/versePanel";
import type { Word } from "../src/lib/wordTypes";

const word = (over: Partial<Word>): Word => ({ id: "G26", lang: "Greek", script: "ἀγάπη", translit: "agapē", strongs: "agape", meaning: "love, i.e. affection", kjv: "", pron: "", entry: "m", count: 116, ...over });
const rows: PanelRow[] = [
  { gloss: "loved", word: word({}) },
  { gloss: "world", word: word({ id: "G2889", script: "κόσμος", translit: "kosmos", meaning: "orderly arrangement" }) },
];
const base = { label: "John 3:16", state: "ready" as const, rows, page: 0, pages: 1, canStep: { back: false, forward: false }, onPick: () => {}, onMore: () => {}, onStep: () => {}, onClose: () => {} };
const render = (over: Partial<Parameters<typeof WordsInVerse>[0]> = {}) => renderToStaticMarkup(<WordsInVerse {...base} {...over} />);
const text = (html: string) => html.replace(/<[^>]+>/g, "\n").replace(/\n+/g, "\n");
const button = (html: string, name: string) => html.match(/<button[^>]*>[^]*?<\/button>/g)?.find((b) => b.includes(name)) ?? null;

describe("Words in this verse", () => {
  it("shows the heading, the verse and each row", () => {
    const t = text(render());
    for (const s of ["Words in this verse", "John 3:16", "1", "loved", "agapē", "ἀγάπη", "love, i.e. affection", "2", "world", "kosmos", "κόσμος", "orderly arrangement", "English here is word for word, so it may differ from your translation."]) expect(t).toContain(s);
  });
  it("offers the next nine only when there are more", () => {
    const t = text(render({ pages: 3, page: 0 }));
    expect(t).toContain("Next nine");
    expect(t).toContain("1 of 3");
    const one = text(render());
    expect(one).not.toContain("Next nine");
    expect(one).not.toContain("1 of");
  });
  it("steps only when the result spans verses", () => {
    const back = button(render({ canStep: { back: false, forward: true } }), "Previous verse");
    expect(back).toMatch(/disabled/);
    expect(button(render({ canStep: { back: false, forward: true } }), "Next verse")).not.toMatch(/disabled/);
    const none = text(render());
    expect(none).not.toContain("Previous verse");
    expect(none).not.toContain("Next verse");
  });
  it("says what is happening when there are no rows", () => {
    expect(text(render({ state: "loading", rows: [] }))).toContain("Loading the words in John 3:16…");
    const failed = text(render({ state: "failed", failure: "This device is locked — enter the PIN again", rows: [] }));
    expect(failed).toContain("This device is locked");
    expect(failed).not.toContain("agapē");
    expect(text(render({ rows: [] }))).toContain("No words listed for John 3:16.");
  });
});
