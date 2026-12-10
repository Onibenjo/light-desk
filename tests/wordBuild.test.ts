import { describe, it, expect } from "vitest";
import { postedGreek, tidy, buildWords, type RawEntry } from "../src/lib/wordBuild";

const raw = (over: Partial<RawEntry>): RawEntry => ({ id: "G26", lang: "Greek", script: "ἀγάπη", translit: "agápē", meaning: "love, i.e. affection or benevolence", kjv: "love, charity", ...over });

describe("postedGreek", () => {
  it("drops accents and keeps long-vowel marks", () => {
    expect(postedGreek("agápē")).toBe("agapē");
    expect(postedGreek("lógos")).toBe("logos");
    expect(postedGreek("zōḗ")).toBe("zōē");
    expect(postedGreek("pneûma")).toBe("pneuma");
  });
});

describe("tidy", () => {
  it("collapses whitespace and trims, changing nothing else", () => {
    expect(tidy("  love,\n i.e.  affection ")).toBe("love, i.e. affection");
  });
});

describe("buildWords", () => {
  it("builds a Greek word", () => {
    expect(buildWords([raw({})], {}, { G26: 116 })).toEqual([
      { id: "G26", lang: "Greek", script: "ἀγάπη", translit: "agapē", strongs: "agápē", meaning: "love, i.e. affection or benevolence", kjv: "love, charity", count: 116 },
    ]);
  });
  it("uses the modern Hebrew spelling when there is one, Strong's when not", () => {
    const h = raw({ id: "H7307", lang: "Hebrew", script: "רוּחַ", translit: "rûwach", meaning: "wind", kjv: "spirit" });
    expect(buildWords([h], { H7307: "ruach" }, {})[0].translit).toBe("ruach");
    expect(buildWords([h], {}, {})[0]).toMatchObject({ translit: "rûwach", strongs: "rûwach", count: 0 });
  });
  it("keeps Aramaic as its own language", () => {
    expect(buildWords([raw({ id: "H426", lang: "Aramaic" })], {}, {})[0].lang).toBe("Aramaic");
  });
  it("normalises ids", () => {
    expect(buildWords([raw({ id: "g0026" })], {}, {})[0].id).toBe("G26");
  });
  it("falls back to the KJV usage when Strong's gives no definition, and drops an entry with neither", () => {
    expect(buildWords([raw({ meaning: " ", kjv: "love" })], {}, {})[0].meaning).toBe("love");
    expect(buildWords([raw({ meaning: "", kjv: "" })], {}, {})).toEqual([]);
  });
});
