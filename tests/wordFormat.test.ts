import { describe, it, expect } from "vitest";
import { wordHeader, wordLabel, wordParts, wordOnly } from "../src/lib/wordFormat";
import type { Word } from "../src/lib/wordTypes";

const agape: Word = { id: "G26", lang: "Greek", script: "ἀγάπη", translit: "agapē", strongs: "agápē", meaning: "love, i.e. affection or benevolence", kjv: "love, charity", count: 116 };

describe("word post", () => {
  it("is three lines", () => {
    expect(wordParts(agape)).toEqual(["agapē (ἀγάπη)\nGreek · Strong's G26\nlove, i.e. affection or benevolence"]);
  });
  it("names Aramaic", () => {
    expect(wordHeader({ ...agape, id: "H426", lang: "Aramaic" })).toBe("agapē (ἀγάπη)\nAramaic · Strong's H426");
  });
  it("carries a reference on line 2", () => {
    expect(wordHeader(agape, "John 3:16")).toBe("agapē (ἀγάπη)\nGreek · Strong's G26 · John 3:16");
  });
  it("copies the word only", () => {
    expect(wordOnly(agape)).toBe("agapē (ἀγάπη)\nGreek · Strong's G26");
  });
  it("labels the log entry", () => {
    expect(wordLabel(agape)).toBe("agapē · G26");
  });
  it("never puts the KJV line in the post", () => {
    expect(wordParts(agape).join("\n")).not.toContain("charity");
  });
  it("splits a long meaning into parts, each under the limit, each with the header", () => {
    const long = { ...agape, meaning: Array.from({ length: 60 }, (_, i) => `clause ${i}`).join("; ") };
    const parts = wordParts(long, { max: 200 });
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) {
      expect(p.length).toBeLessThanOrEqual(200);
      expect(p.startsWith(wordHeader(long) + "\n")).toBe(true);
    }
    expect(parts.map((p) => p.slice(wordHeader(long).length + 1)).join(" ")).toBe(long.meaning);
  });
  it("splits a meaning with no spaces rather than exceed the limit", () => {
    const parts = wordParts({ ...agape, meaning: "x".repeat(500) }, { max: 200 });
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(200);
    expect(parts.map((p) => p.split("\n")[2]).join("")).toBe("x".repeat(500));
  });
});
