import { describe, it, expect } from "vitest";
import words from "../src/data/words.json";
import aliases from "../src/data/wordAliases.json";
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
  // A typed spelling copies only through an alias, so whatever is typed, the
  // word copied is the alias's word or none.
  const index = buildWordIndex(all, aliases);
  const aliasFor = new Map(Object.entries(aliases).map(([spelling, id]) => [normalizeWord(spelling), id]));
  const copiedWrongly = (typed: Iterable<string>) => {
    // A Latin spelling is searched by its folded form alone, so each form is searched once.
    const exactFor = new Map<string, Word | null>();
    const copied: string[] = [];
    for (const word of typed) {
      const key = normalizeWord(word);
      if (!exactFor.has(key)) exactFor.set(key, searchWords(index, word).exact);
      const exact = exactFor.get(key);
      if (exact && exact.id !== aliasFor.get(key)) copied.push(`${word} → ${exact.id}`);
    }
    return copied;
  };
  it("never copies a word for a word of the KJV, unless an alias says which", () => {
    const distinct = new Set((kjv as string[][][]).flat(2).flatMap((verse) => verse.split(/\s+/)));
    const typed = [...distinct].filter((word) => wordQuery(word)?.kind === "word");
    expect(typed.length).toBeGreaterThan(10000);
    expect(copiedWrongly(typed)).toEqual([]);
    expect(searchWords(index, "ruach").exact?.id).toBe("H7307");
  }, 60_000);
  it("never copies a word for modern English, unless an alias says which", () => {
    const modern = (
      "hi phone team goal sane nice dad meter sugar china coach beach bus plus boots seeker tom maria rabbit salad peach zoo zone " +
      "rhyme scene idea crisis character ego okay hello test church pastor bible email service online prayer worship sermon sunday " +
      "yes no thanks please sorry"
    ).split(" ");
    expect(copiedWrongly(modern)).toEqual([]);
  });
  it("never copies a word for its own spelling unless that spelling is an alias", () => {
    const copied: string[] = [];
    for (const w of all) {
      const exact = searchWords(index, w.translit).exact;
      if (exact && !aliasFor.has(normalizeWord(w.translit))) copied.push(`${w.translit} → ${exact.id}`);
    }
    expect(copied).toEqual([]);
  }, 60_000);
  it("gives every alias as the exact match for its spelling", () => {
    for (const [spelling, id] of Object.entries(aliases)) expect(searchWords(index, spelling).exact?.id, spelling).toBe(id);
  });
  it("aliases only words the spelling itself finds, but for the listed exceptions", () => {
    // Spellings preachers use that the matcher cannot reach on its own.
    const UNREACHABLE: Record<string, string> = {
      tetelestai: "an inflected form (\"it is finished\") of teleō",
      hallelujah: "Strong's has the word only as the Greek allēlouïa",
      shema: "the Shema's verb is shama; nouns spelled shema fill the list",
      yahweh: "Strong's spells the Name yehovah",
      shaddai: "Strong's spells it shadday; commoner close words fill the list",
      jireh: "Strong's has it only in the name yehovah yireh",
      nissi: "Strong's has it only in the name yehovah nissi",
      chabod: "ch folds to h, not to the k of kavod",
    };
    const plain = buildWordIndex(all, {});
    const missed: string[] = [];
    for (const [spelling, id] of Object.entries(aliases)) {
      const found = searchWords(plain, spelling).matches.some((m) => m.word.id === id);
      if (found === spelling in UNREACHABLE) missed.push(`${spelling} → ${id}${found ? " (now found: drop the exception)" : ""}`);
    }
    expect(missed).toEqual([]);
  });
  it("searches all the words quickly", () => {
    const t = performance.now();
    searchWords(index, "doonamiss");
    expect(performance.now() - t).toBeLessThan(100);
  });
});
