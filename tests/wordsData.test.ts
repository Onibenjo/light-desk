import { describe, it, expect } from "vitest";
import words from "../src/data/words.json";
import aliases from "../src/data/wordAliases.json";
import english from "../src/data/wordEnglish.json";
import kjv from "../src/data/kjv.json";
import type { Word } from "../src/lib/wordTypes";
import { buildWordIndex, normalizeWord, searchWords } from "../src/lib/wordSearch";
import { wordQuery } from "../src/lib/wordInput";

const all = words as Word[];
const byId = new Map(all.map((w) => [w.id, w]));
// The source's order of combining marks is not ours to dictate.
const bare = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "");

describe("words.json", () => {
  it("has both testaments' worth of entries", () => {
    expect(all.filter((w) => w.lang === "Greek").length).toBeGreaterThan(5000);
    expect(all.filter((w) => w.lang !== "Greek").length).toBeGreaterThan(8000);
    expect(all.some((w) => w.lang === "Aramaic")).toBe(true);
    expect(byId.get("H426")!.lang).toBe("Aramaic");
    expect(byId.get("H1247")!.lang).toBe("Aramaic");
    expect(byId.get("H7307")!.lang).toBe("Hebrew");
  });
  it("has the words the spec names", () => {
    expect(byId.get("G26")).toMatchObject({ lang: "Greek", translit: "agapē" });
    expect(bare(byId.get("G26")!.script)).toBe(bare("ἀγάπη"));
    expect(byId.get("G26")!.meaning).toMatch(/^love/);
    expect(byId.get("H7307")).toMatchObject({ lang: "Hebrew" });
    expect(bare(byId.get("H7307")!.script)).toBe(bare("רוּחַ"));
  });
  it("has no empty field that is posted", () => {
    for (const w of all) expect(w.script && w.translit && w.meaning, w.id).toBeTruthy();
  });
  it("has meanings free of what the source's split left behind", () => {
    // Strong's own printed text leaves these brackets unbalanced (or the source
    // lost the bracket before ":--"); the text is not ours to change.
    const UNBALANCED = new Set([
      "G1744", "G2537", "G2858", "G3132", "G3326", "G3844", "G4553", "G4706", "G5180", "G5225", "G5259", "G5273", "G5506", "G5525",
      "H520", "H3283", "H3778", "H4791", "H6465", "H7306", "H7992", "H8059", "H8628",
    ]);
    // "I" is the whole of Strong's definition for these.
    const ONE_LETTER = new Set(["H576", "H589", "H595"]);
    const balanced = (s: string, open: string, close: string) => {
      let depth = 0;
      for (const ch of s) {
        if (ch === open) depth++;
        else if (ch === close && --depth < 0) return false;
      }
      return depth === 0;
    };
    for (const { id, meaning: m } of all) {
      if (!UNBALANCED.has(id)) {
        expect(balanced(m, "(", ")") && balanced(m, "[", "]"), `${id}: ${m}`).toBe(true);
      }
      expect(m, id).not.toMatch(/[{}]|--/);
      // An opening bracket or quote may start a definition; other punctuation may not.
      expect(m, id).not.toMatch(/^(?:compare\b|corresponding to\b|and \d|(?![("'‘“[])\p{P})/iu);
      if (!ONE_LETTER.has(id)) expect(m.length, id).toBeGreaterThanOrEqual(2);
    }
    for (const id of UNBALANCED) expect(balanced(byId.get(id)!.meaning, "(", ")"), `${id} is now balanced: drop it from the list`).toBe(false);
  });
  it("points every alias at a real word", () => {
    for (const [spelling, id] of Object.entries(aliases)) expect(byId.has(id), `${spelling} → ${id}`).toBe(true);
    expect(bare(byId.get("G2222")!.script)).toBe(bare("ζωή"));
    expect(bare(byId.get("H7965")!.script)).toBe(bare("שָׁלוֹם"));
    expect(byId.get("G5")!.meaning).toMatch(/^father/);
    expect(byId.get("G5614")!.meaning).toMatch(/hosanna/);
    expect(byId.get("H5542")!.meaning).toMatch(/pause/);
    expect(byId.get("G3134")!.meaning).toMatch(/^maranatha/);
    expect(byId.get("G239")!.meaning).toMatch(/^praise ye Jah/);
  });
  it("never copies a word for an English word in the KJV, unless an alias says which", () => {
    const index = buildWordIndex(all, aliases, english);
    const aliasFor = new Map(Object.entries(aliases).map(([spelling, id]) => [normalizeWord(spelling), id]));
    const distinct = new Set((kjv as string[][][]).flat(2).flatMap((verse) => verse.split(/\s+/)));
    // A Latin spelling is searched by its folded form alone, so each form is searched once.
    const exactFor = new Map<string, Word | null>();
    const copied: string[] = [];
    let checked = 0;
    for (const word of distinct) {
      if (wordQuery(word)?.kind !== "word") continue;
      checked++;
      const key = normalizeWord(word);
      if (!exactFor.has(key)) exactFor.set(key, searchWords(index, word).exact);
      const exact = exactFor.get(key);
      if (exact && exact.id !== aliasFor.get(key)) copied.push(`${word} → ${exact.id}`);
    }
    expect(checked).toBeGreaterThan(10000);
    expect(copied).toEqual([]);
    expect(searchWords(index, "agape").exact?.id).toBe("G26");
    expect(searchWords(index, "ruach").exact?.id).toBe("H7307");
  }, 60_000);
  it("gives every alias as the exact match for its spelling", () => {
    const index = buildWordIndex(all, aliases, english);
    for (const [spelling, id] of Object.entries(aliases)) expect(searchWords(index, spelling).exact?.id, spelling).toBe(id);
  });
  it("searches all the words quickly", () => {
    const index = buildWordIndex(all, aliases, english);
    const t = performance.now();
    searchWords(index, "doonamiss");
    expect(performance.now() - t).toBeLessThan(100);
  });
});
