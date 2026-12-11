import { describe, it, expect } from "vitest";
import { countEnglish, kjvForms, parseEnglish } from "../src/lib/englishWords";
import type { VerseWords } from "../src/lib/verseWords";
import english from "../src/data/englishWords.json";
import words from "../src/data/words.json";

describe("countEnglish", () => {
  const verses: VerseWords = [[[
    [["the glory", "G1391"], ["glory", "G1391"], ["glory", "H3519"]],
    [["the", "G3739"], ["He dwelt", "G4637"]],
  ]]];
  const index = countEnglish(verses);

  it("counts each English word for the word it stands for, most-used first", () => {
    expect(index.glory).toEqual([["G1391", 2], ["H3519", 1]]);
    expect(index.dwelt).toEqual([["G4637", 1]]);
  });

  it("drops filler words from a phrase but keeps one standing alone", () => {
    expect(index.he).toBeUndefined();
    expect(index.the).toEqual([["G3739", 1]]);
  });

  it("breaks ties by Strong's number in natural order", () => {
    expect(countEnglish([[[[["x", "G10"], ["x", "G2"]]]]]).x).toEqual([["G2", 1], ["G10", 1]]);
  });

  it("keeps at most nine words for each English word", () => {
    const many: VerseWords = [[[Array.from({ length: 12 }, (_, i) => ["x", `G${i + 1}`] as [string, string])]]];
    expect(countEnglish(many).x).toHaveLength(9);
  });
});

describe("kjvForms", () => {
  it("folds KJV endings to the forms the English uses", () => {
    expect(kjvForms("hath")).toEqual(["has"]);
    expect(kjvForms("doth")).toEqual(["does"]);
    expect(kjvForms("saith")).toEqual(["says"]);
    expect(kjvForms("loveth")).toEqual(["lovs", "loves"]);
    expect(kjvForms("knoweth")).toEqual(["knows", "knowes"]);
    expect(kjvForms("lovest")).toEqual(["lov", "love"]);
    expect(kjvForms("givest")).toEqual(["giv", "give"]);
  });

  it("gives nothing for a plain word or a stem too short", () => {
    expect(kjvForms("est")).toEqual([]);
    expect(kjvForms("glory")).toEqual([]);
  });
});

describe("parseEnglish", () => {
  it("keeps only well-formed entries", () => {
    expect(parseEnglish(null)).toEqual({});
    expect(parseEnglish("broken")).toEqual({});
    expect(parseEnglish([])).toEqual({});
    expect(parseEnglish({ glory: [["G1391", 146], ["bad"], [1, 2]], love: "x" })).toEqual({ glory: [["G1391", 146]] });
  });
});

describe("the bundled English index", () => {
  const data = english as unknown as Record<string, [string, number][]>;
  const first2 = (w: string) => data[w].slice(0, 2).map(([id]) => id);

  it("finds doxa and kavod for glory, pneuma and ruach for spirit", () => {
    expect(first2("glory")).toEqual(["G1391", "H3519"]);
    expect(first2("spirit")).toEqual(["G4151", "H7307"]);
  });

  it("names only words the word list has", () => {
    const ids = new Set((words as { id: string }[]).map((w) => w.id));
    const missing = Object.values(data).flat().filter(([id]) => !ids.has(id));
    expect(missing).toEqual([]);
  });
});
