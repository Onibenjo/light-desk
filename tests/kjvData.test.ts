import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import kjv from "../src/data/kjv.json";
import verseWords from "../src/data/verseWords.json";
import { BOOKS } from "../src/lib/books";
import { parseReference } from "../src/lib/reference";

const K = kjv as string[][][];
const at = (name: string, c: number, v: number) => K[BOOKS.findIndex((b) => b.name === name)][c - 1][v - 1];

describe("kjv.json", () => {
  it("is the whole Bible in standard numbering", () => {
    expect(K.length).toBe(66);
    expect(K.reduce((n, b) => n + b.length, 0)).toBe(1189);
    expect(K.reduce((n, b) => n + b.reduce((m, c) => m + c.length, 0), 0)).toBe(31102);
  });
  it("has every chapter the length the Greek and Hebrew texts give it", () => {
    const differ: string[] = [];
    K.forEach((b, bi) => b.forEach((c, ci) => { const w = (verseWords as unknown[][][])[bi]?.[ci]?.length; if (w !== c.length) differ.push(`${BOOKS[bi].name} ${ci + 1}: ${c.length} vs ${w}`); }));
    expect(differ).toEqual([]);
  });
  it("holds the verse and nothing else", () => {
    const bad: string[] = [];
    K.forEach((b, bi) => b.forEach((c, ci) => c.forEach((t, vi) => {
      if (!t || /[«»\[\]{}]|\.\.\.|: (Heb|Gr|Chaldee)\.|: or,| etc\.|\s{2}|^\s|\s$/.test(t) || !/[A-Za-z.,;:!?)']$/.test(t)) bad.push(`${BOOKS[bi].name} ${ci + 1}:${vi + 1} ${t.slice(-60)}`);
    })));
    expect(bad.slice(0, 10)).toEqual([]);
  });
  it("has no verse that begins with a Psalm 119 letter heading", () => {
    const bad: string[] = [];
    K.forEach((b, bi) => b.forEach((c, ci) => c.forEach((t, vi) => {
      if (/^[A-Z]{2,}\. /.test(t) || /^[֐-׿]/.test(t)) bad.push(`${BOOKS[bi].name} ${ci + 1}:${vi + 1} ${t.slice(0, 30)}`);
    })));
    expect(bad).toEqual([]);
    expect(at("Psalms", 119, 1)).toMatch(/^Blessed are the undefiled in the way/);
    expect(at("Psalms", 119, 169)).toMatch(/^Let my cry come near before thee/);
  });
  it("is the file the build wrote", () => {
    const sha = createHash("sha256").update(readFileSync(join(__dirname, "../src/data/kjv.json"))).digest("hex");
    expect(sha, "kjv.json changed — if you rebuilt it on purpose, update this hash").toBe("4a43ace3d84ea5d6e5bd5fe9fa333c1a78509c26d818fb3f567401793df3ee74");
  });
  it("has the letters it had: no verse cut short, no note left in", () => {
    const all = K.flat(2);
    // a–z, either case, over the whole text; a lost word or a surviving note moves it
    expect(all.reduce((n, t) => n + (t.match(/[a-z]/gi)?.length ?? 0), 0), "letters in kjv.json").toBe(3222423);
    const short = K.flatMap((b, bi) => b.flatMap((c, ci) => c.flatMap((t, vi) => (t.length < 12 ? [`${BOOKS[bi].name} ${ci + 1}:${vi + 1} ${t}`] : []))));
    expect(short, "verses shorter than 12 characters").toEqual(["John 11:35 Jesus wept."]);
  });
  it("reads right where it used to be wrong", () => {
    expect(at("1 Kings", 22, 43)).toContain("in the eyes of the LORD: nevertheless the high places were not taken away");
    expect(at("3 John", 1, 14)).toContain("face to face. Peace be to thee.");
    expect(at("Genesis", 1, 4)).toBe("And God saw the light, that it was good: and God divided the light from the darkness.");
    expect(at("Genesis", 1, 6)).toMatch(/from the waters\.$/);
    expect(at("Psalms", 23, 1)).toBe("The LORD is my shepherd; I shall not want.");
    expect(at("Psalms", 3, 1)).toMatch(/^LORD, how are they increased/);
    expect(at("Romans", 16, 27)).toMatch(/for ever\. Amen\.$/);
    expect(at("Matthew", 22, 1)).toBe("And Jesus answered and spake unto them again by parables, and said,");
    expect(at("Matthew", 22, 2)).toMatch(/^The kingdom of heaven is like unto a certain king/);
    expect(at("Matthew", 22, 44)).toMatch(/^The LORD said unto my Lord/);
    expect(at("Matthew", 2, 23)).toMatch(/^And he came and dwelt in a city called Nazareth/);
    expect(at("Matthew", 26, 75)).toMatch(/And he went out, and wept bitterly\.$/);
    expect(at("Mark", 4, 41)).toMatch(/^And they feared exceedingly/);
    expect(at("Mark", 7, 37)).toMatch(/He hath done all things well/);
    expect(at("Mark", 8, 38)).toMatch(/^Whosoever therefore shall be ashamed of me/);
    expect(at("1 Samuel", 20, 42)).toMatch(/and Jonathan went into the city\.$/);
    expect(at("3 John", 1, 14)).toMatch(/Greet the friends by name\.$/);
    expect(at("Revelation", 12, 17)).toMatch(/testimony of Jesus Christ\.$/);
    expect(at("Revelation", 13, 1)).toMatch(/^And I stood upon the sand of the sea, and saw a beast/);
    expect(at("John", 3, 16)).toBe("For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.");
    expect(at("John", 11, 35)).toBe("Jesus wept.");
    expect(at("Joshua", 19, 2)).toMatch(/Beersheba, or Sheba, and Moladah/);
  });
  it("keeps the divine name in capitals", () => {
    const all = K.flat(2).join(" ");
    expect((all.match(/\bLORD\b/g) ?? []).length).toBeGreaterThan(6400);
    expect((all.match(/\bGOD\b/g) ?? []).length).toBeGreaterThan(290);
  });
  it("can look up the verses it used to refuse", () => {
    for (const q of ["matthew 2:23", "matthew 22:46", "matthew 26:75", "mark 4:41", "mark 7:37", "mark 8:38"]) expect(parseReference(q), q).toBeDefined();
    // parseReference refuses a start verse past the chapter's end (it clamps only an end verse)
    for (const q of ["1 samuel 20:43", "1 kings 22:54", "3 john 1:15", "revelation 12:18"]) expect(parseReference(q), q).toBeUndefined();
  });
});
