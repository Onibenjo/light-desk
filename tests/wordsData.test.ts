import { describe, it, expect } from "vitest";
import words from "../src/data/words.json";
import aliases from "../src/data/wordAliases.json";
import kjv from "../src/data/kjv.json";
import type { Word } from "../src/lib/wordTypes";
import { buildWordIndex, normalizeWord, searchWords } from "../src/lib/wordSearch";
import { wordQuery } from "../src/lib/wordInput";
import { wordHeader, wordParts } from "../src/lib/wordFormat";
import { MAX_MESSAGE_CHARS } from "../src/lib/format";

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

describe("words.json: Strong's entry and pronunciation", () => {
  it("has G1391 as e-Sword lays it out", () => {
    const w = byId.get("G1391")!;
    expect(w.pron).toBe("dox'-ah");
    expect(w.entry).toBe("From the base of G1380; glory (as very apparent), in a wide application (literal or figurative, objective or subjective): - dignity, glory(-ious), honour, praise, worship.");
  });
  it("has G26", () => {
    const w = byId.get("G26")!;
    expect(w.pron).toBe("ag-ah'-pay");
    expect(w.entry).toBe("From G25; love, i.e. affection or benevolence; specially (plural) a love-feast: - (feast of) charity(-ably), dear, love.");
  });
  it("has H7307 with the source's own markers", () => {
    const w = byId.get("H7307")!;
    expect(w.pron).toBe("roo'-akh");
    expect(w.entry).toMatch(/^From H7306; wind; by resemblance breath/);
    expect(w.entry).toMatch(/: - air, anger, blast, breath, × cool, courage, mind, × quarter, × side, spirit\(-ual\), tempest, × vain, \(whirl-\) wind\(-y\)\.$/);
  });
  it("has G32 as one sentence, the derivation's bracket closed by the definition", () => {
    expect(byId.get("G32")!.entry.normalize("NFC")).toBe('From ἀγγέλλω (probably derived from G71; compare G34) (to bring tidings); a messenger; especially an "angel"; by implication, a pastor: - angel, messenger.');
  });
  it("renders the pieces a part is missing as a sentence", () => {
    // G2022: no definition, its "to pour upon" sits in the KJV field of the source.
    expect(byId.get("G2022")!.entry.normalize("NFC")).toBe("From G1909 and χέω (to pour); to pour upon: - pour in.");
    // H3969: "(Aramaic) corresponding to", a stray "}" in the source dropped.
    expect(byId.get("H3969")!.entry).toBe("(Aramaic) corresponding to H3967; properly, a primitive numeral; a hundred; also as a multiplicative and a fraction: - hundred.");
  });
  it("has a Greek cross-reference to a Hebrew number as H", () => {
    expect(byId.get("G2")!.entry).toBe("Of Hebrew origin (H175); Aaron, the brother of Moses: - Aaron.");
  });
  it("leaves out an editor's note", () => {
    expect(byId.get("H269")!.entry).toBe("Irregular feminine of H251; a sister (used very widely [like H251], literally and figuratively): - (an-) other, sister, together.");
    expect(byId.get("H2617")!.entry).not.toMatch(/corrected|lemma/);
  });
  it("has an entry free of markup and source notation, every cross-reference with its letter", () => {
    for (const { id, entry: e } of all) {
      expect(e, id).toBeTruthy();
      expect(e, id).not.toMatch(/[<>{}\t\n]|:--|  |^\s|\s$/);
      expect(e, id).not.toMatch(/: -$|[;:,]: -|\(\)/);
      // An opening bracket or quote may start an entry ("(Aramaic) corresponding to ..."); other punctuation may not.
      expect(e, id).not.toMatch(/^(?![("'‘“[])\p{P}/u);
      expect(e, id).not.toMatch(/\b[GH]0\d|\b[GH]\d{5}|\b[GH]\b(?!\d)(?=\s*\d)/);
    }
  });
  it("leaves Strong's own unlinked numbers as the source has them (checked: the source has no <strongsref> there)", () => {
    expect(byId.get("G1548")!.entry).toBe("From G1537 and G1061; the same as 1547: - give in marriage.");
    expect(byId.get("G2705")!.entry).toBe("From 2596 and 5368; to kiss earnestly: - kiss.");
  });
  it("has a plain pronunciation for every word", () => {
    // Two pronunciations are printed with brackets in the source; they are Strong's, so they stay, named here.
    const BRACKETED: Record<string, string> = { G1490: "i deh may'-(gheh)", H3239: "yaw-no'-akh or (with enclitic) Yanowchah yaw-no'-khaw" };
    for (const w of all) {
      expect(w.pron.trim(), w.id).not.toBe("");
      expect(w.pron, w.id).not.toMatch(/[<>]/);
      if (BRACKETED[w.id]) expect(w.pron).toBe(BRACKETED[w.id]);
      else expect(w.pron, w.id).toMatch(/^[\p{L}'\- ]+$/u);
    }
  });
  it("carries what Strong's printed outside the three elements, in the source's order", () => {
    // A second ":--" inside the usage is a seam too.
    expect(byId.get("G2384")!.entry).toBe("Of Hebrew origin (H3290); Jacob (i.e. Ja`akob), the progenitor of the Israelites: - also an Israelite: - Jacob.");
    expect(byId.get("G3354")!.entry.normalize("NFC")).toBe("From G3358; to measure (i.e. ascertain in size by a fixed standard); by implication, to admeasure (i.e. allot by rule): - figuratively, to estimate: - measure, mete.");
    // A usage that runs on past </kjv_def>.
    expect(byId.get("G1511")!.entry).toBe("Present infinitive from G1510; to exist: - am, was. come, is, X lust after, X please well, there is, to be, was.");
    // "Compare ..." after the usage.
    expect(byId.get("G25")!.entry.normalize("NFC")).toBe("Perhaps from ἄγαν (much) [or compare H5689]; to love (in a social or moral sense): - (be-)love(-ed). Compare G5368.");
    // A note after the usage, with Greek and cross-references inside it.
    expect(byId.get("G1")!.entry.normalize("NFC")).toBe("Of Hebrew origin; the first letter of the alphabet; figuratively, only (from its use as a numeral) the first: - Alpha. Often used (usually ἄν, before a vowel) also in composition (as a contraction from G427) in the sense of privation; so, in many words, beginning with this letter; occasionally in the sense of union (as a contraction of G260).");
    // An alternate form between the headword and the derivation.
    expect(byId.get("G1632")!.entry.normalize("NFC")).toBe("Or (by variation) ἐκχύνω from G1537 and χέω (to pour); to pour forth; figuratively, to bestow: - gush (pour) out, run greedily (out), shed (abroad, forth), spill.");
  });
  it("has pinned numbers", () => {
    expect(all.filter((w) => !w.entry.includes(": - "))).toHaveLength(1); // no KJV usage
    expect(Math.max(...all.map((w) => w.entry.length))).toBe(1111); // H7725
    expect(all.filter((w) => wordParts(w).length > 1).map((w) => w.id)).toEqual(["H7725"]);
  });
  it("keeps every part of every post inside the limit, with the header, and loses nothing", () => {
    for (const w of all) {
      const parts = wordParts(w);
      const head = wordHeader(w) + "\n";
      for (const p of parts) {
        expect(p.length, w.id).toBeLessThanOrEqual(MAX_MESSAGE_CHARS);
        expect(p.startsWith(head), w.id).toBe(true);
      }
      expect(parts.map((p) => p.slice(head.length)).join(" "), w.id).toBe(w.entry);
    }
  });
});
