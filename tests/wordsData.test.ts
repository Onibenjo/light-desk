import { describe, it, expect } from "vitest";
import words from "../src/data/words.json";
import aliases from "../src/data/wordAliases.json";
import type { Word } from "../src/lib/wordTypes";
import { buildWordIndex, searchWords } from "../src/lib/wordSearch";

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
  it("points every alias at a real word", () => {
    for (const [spelling, id] of Object.entries(aliases)) expect(byId.has(id), `${spelling} → ${id}`).toBe(true);
    expect(bare(byId.get("G2222")!.script)).toBe(bare("ζωή"));
    expect(bare(byId.get("H7965")!.script)).toBe(bare("שָׁלוֹם"));
  });
  it("never gives a lone exact match for a common English word", () => {
    const index = buildWordIndex(all, aliases);
    for (const q of ["love", "grace", "faith", "peace", "hope", "joy", "mercy", "blood", "cross", "man"]) {
      expect(searchWords(index, q).exact, q).toBeNull();
    }
    expect(searchWords(index, "agape").exact?.id).toBe("G26");
    expect(searchWords(index, "ruach").exact?.id).toBe("H7307");
  });
  it("gives every alias as the exact match for its spelling", () => {
    const index = buildWordIndex(all, aliases);
    for (const [spelling, id] of Object.entries(aliases)) expect(searchWords(index, spelling).exact?.id, spelling).toBe(id);
  });
  it("searches all the words quickly", () => {
    const index = buildWordIndex(all, aliases);
    const t = performance.now();
    searchWords(index, "doonamiss");
    const ms = performance.now() - t;
    console.info(`searchWords("doonamiss") took ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(100);
  });
});
