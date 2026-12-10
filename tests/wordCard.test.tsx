import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { WordCard } from "../src/app/WordCard";
import { wordParts } from "../src/lib/wordFormat";
import type { Word } from "../src/lib/wordTypes";

const agape: Word = {
  id: "G26",
  lang: "Greek",
  script: "ἀγάπη",
  translit: "agapē",
  strongs: "agape",
  meaning: "love, i.e. affection or benevolence",
  kjv: "love, charity",
  count: 116,
};

const render = (word: Word = agape, parts: string[] = wordParts(word)) =>
  renderToStaticMarkup(<WordCard word={word} parts={parts} copiedPart={0} onCopyPart={() => {}} onCopyWordOnly={() => {}} />);
const text = (html: string) => html.replace(/<[^>]+>/g, "\n").replace(/\n+/g, "\n");

describe("the word card", () => {
  it("shows the header and the meaning as they will be posted", () => {
    const t = text(render());
    expect(t).toContain("agapē (ἀγάπη)");
    expect(t).toContain("Greek · Strong&#x27;s G26");
    expect(t).toContain("love, i.e. affection or benevolence");
  });

  it("shows how the KJV translates it, and leaves the line out when there is nothing to say", () => {
    expect(text(render())).toContain("KJV translates it: love, charity");
    expect(text(render({ ...agape, kjv: "" }))).not.toContain("KJV translates it");
  });

  it("offers Copy again and Copy word only for a post in one part", () => {
    const html = render();
    expect(html).toContain("Copy again");
    expect(html).toContain("Copy word only");
    expect(html).not.toContain("Copy part 1");
  });

  it("offers a button per part, and no Copy again, for a post in two", () => {
    const html = render(agape, ["a\nb\none", "a\nb\ntwo"]);
    expect(html).toContain("Copy part 1");
    expect(html).toContain("Copy part 2");
    expect(html).not.toContain("Copy again");
  });
});
