import { describe, it, expect } from "vitest";
import { postedGreek, tidy, buildWords, cleanMeaning, composeEntry, cleanGloss, verseWordOf, uniqueWords, subscriptionStart, type RawEntry } from "../src/lib/wordBuild";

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
    expect(buildWords([raw({ pron: " ag-ah'-pay ", entry: { derivation: "from G25;", definition: " love, i.e. affection or benevolence", usage: ":--love, charity" } })], {}, { G26: 116 })).toEqual([
      { id: "G26", lang: "Greek", script: "ἀγάπη", translit: "agapē", strongs: "agápē", meaning: "love, i.e. affection or benevolence", kjv: "love, charity", count: 116, pron: "ag-ah'-pay", entry: "From G25; love, i.e. affection or benevolence: - love, charity" },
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

describe("cleanMeaning", () => {
  it("leaves a clean definition alone", () => {
    expect(cleanMeaning("love, i.e. affection or benevolence; specially (plural) a love-feast", "from 25;")).toBe(
      "love, i.e. affection or benevolence; specially (plural) a love-feast",
    );
    expect(cleanMeaning("(adverbially) well", "neuter of 2095;")).toBe("(adverbially) well");
  });
  it("drops the end of a bracket the derivation left open, and the gloss that closes it", () => {
    expect(
      cleanMeaning('compare 34) (to bring tidings); a messenger; especially an "angel"; by implication, a pastor', "from ἀγγέλλω (probably derived from 71;"),
    ).toBe('a messenger; especially an "angel"; by implication, a pastor');
    expect(cleanMeaning("of uncertain affinity); to long for", "middle voice from ἵμερος (a yearning;")).toBe("to long for");
    expect(cleanMeaning("by implication, of falling); desire; also ruin", "from 1933 (in the sense of eagerly coveting and rushing upon;")).toBe(
      "desire; also ruin",
    );
  });
  it("keeps an unmatched bracket the derivation did not open", () => {
    expect(cleanMeaning("remission (of debt) or suspension of labor)", "from 8058;")).toBe("remission (of debt) or suspension of labor)");
  });
  it("drops a derivation clause carried over the split", () => {
    expect(cleanMeaning("and 1160; costless, i.e. gratuitous", "from 1 (as negative particle);")).toBe("costless, i.e. gratuitous");
    expect(cleanMeaning("apparently from 3588 and 3739) and 3778 (including its variations); so vast as this", "from (")).toBe("so vast as this");
    expect(cleanMeaning("corresponding to 4461", "of Chaldee origin;")).toBe("");
    expect(cleanMeaning("akin to 4422 and the alternate of 4098); a beggar (as cringing)", "from πτώσσω (to crouch);")).toBe("a beggar (as cringing)");
    expect(cleanMeaning("probably akin to the base of 3433) and probably ὤψ (the face; from 3700); a mole", 'from μῶλος ("moil";')).toBe("a mole");
    expect(cleanMeaning("akin to 260) as adverb; at the same place or time", "from the base of 3674 (")).toBe("at the same place or time");
    expect(cleanMeaning("from 3700) with enclitic of source; from the rear", "adverb from ὄπις (regard;")).toBe("from the rear");
  });
  it("keeps a definition that starts with \"and\"", () => {
    expect(cleanMeaning("and indeed, i.e. nevertheless or notwithstanding", "from 2532 and 1211;")).toBe("and indeed, i.e. nevertheless or notwithstanding");
    expect(cleanMeaning("more earnestly than others), i.e. very promptly", "neuter of 4707 as adverb;")).toBe("more earnestly than others), i.e. very promptly");
  });
  it("drops a KJV-usage tail, leading dashes and stray braces", () => {
    expect(cleanMeaning("--to pour upon:--pour in.")).toBe("to pour upon");
    expect(cleanMeaning("a hundred; also as a multiplicative and a fraction}")).toBe("a hundred; also as a multiplicative and a fraction");
  });
});

describe("buildWords meaning", () => {
  it("cleans the meaning against the derivation, and falls back to the cleaned KJV usage when nothing is left", () => {
    const g = raw({ id: "G4462", meaning: "corresponding to 4461", derivation: "of Chaldee origin;", kjv: "Lord, Rabboni." });
    expect(buildWords([g], {}, {})[0]).toMatchObject({ meaning: "Lord, Rabboni.", kjv: "Lord, Rabboni." });
  });
});

describe("verse words", () => {
  const known = new Set(["G25", "G2316", "G3588", "H1254", "H7225"]);
  it("cleans a gloss", () => {
    expect(cleanGloss("[The] book")).toBe("The book");
    expect(cleanGloss("<the>")).toBe("the");
    expect(cleanGloss("in/ beginning")).toBe("in beginning");
    expect(cleanGloss("  he  created ")).toBe("he created");
  });
  it("strips punctuation and quote marks from the ends, not the inside", () => {
    expect(cleanGloss("world,")).toBe("world");
    expect(cleanGloss("He gave,")).toBe("He gave");
    expect(cleanGloss("eternal.")).toBe("eternal");
    expect(cleanGloss("Philip:")).toBe("Philip");
    expect(cleanGloss("\u201Cwhy?\u201D")).toBe("why");
    expect(cleanGloss("'Abba!'")).toBe("Abba");
    expect(cleanGloss("God's")).toBe("God's");
    expect(cleanGloss("(s)he called")).toBe("(s)he called");
  });
  it("removes the source's own marks", () => {
    expect(cleanGloss("\u00BF from")).toBe("from");
    expect(cleanGloss("Gentiles \u2014")).toBe("Gentiles");
    expect(cleanGloss("{14.25} having been made manifest")).toBe("having been made manifest");
    expect(cleanGloss("{7} knowing")).toBe("knowing");
    expect(cleanGloss("where are? you")).toBe("where are you");
    expect(cleanGloss("how blessed are! you")).toBe("how blessed are you");
    expect(cleanGloss("obj. him")).toBe("him");
    expect(cleanGloss("<obj.>")).toBe("");
    expect(cleanGloss("and obj. Most High the")).toBe("and Most High the");
    expect(cleanGloss("you pl. may pray")).toBe("you may pray");
    expect(cleanGloss("do wash. yourself")).toBe("do wash yourself");
    expect(cleanGloss("and \u2018No")).toBe("and No");
    expect(cleanGloss("15 Lord")).toBe("Lord");
    expect(cleanGloss("do wash, yourself")).toBe("do wash yourself");
    expect(cleanGloss("the disciple,s")).toBe("the disciples");
    expect(cleanGloss("so; then")).toBe("so then");
    expect(cleanGloss("\u2018Abba")).toBe("Abba");
    expect(cleanGloss("a \u2013")).toBe("a");
  });
  it("reads a Greek and a Hebrew row", () => {
    expect(verseWordOf({ gloss: "loved", strongs: "G0025" }, known)).toEqual(["loved", "G25"]);
    expect(verseWordOf({ gloss: "he created", strongs: "H1254A" }, known)).toEqual(["he created", "H1254"]);
  });
  it("drops the article, a word not in words.json, and an empty gloss", () => {
    expect(verseWordOf({ gloss: "<the>", strongs: "G3588" }, known)).toBeNull();
    expect(verseWordOf({ gloss: "x", strongs: "G9999" }, known)).toBeNull();
    expect(verseWordOf({ gloss: " ", strongs: "G0025" }, known)).toBeNull();
  });
  it("finds a word STEPBible numbers differently by its dictionary form", () => {
    const byScript = (lemma: string, lang: "G" | "H") => (lang === "G" && lemma === "εἴδω" ? "G1492" : null);
    const withKnow = new Set([...known, "G1492"]);
    expect(verseWordOf({ gloss: "we know", strongs: "G6063", lemma: "εἴδω" }, withKnow, byScript)).toEqual(["we know", "G1492"]);
    expect(verseWordOf({ gloss: "x", strongs: "G6063", lemma: "nothing" }, withKnow, byScript)).toBeNull();
    expect(verseWordOf({ gloss: "x", strongs: "H9999", lemma: "אחד" }, withKnow, byScript)).toBeNull();
    expect(verseWordOf({ gloss: "x", strongs: "G6063" }, withKnow, byScript)).toBeNull();
    expect(verseWordOf({ gloss: "loved", strongs: "G0025", lemma: "εἴδω" }, known, byScript)).toEqual(["loved", "G25"]);
  });
  it("keeps the first of a repeated word", () => {
    expect(uniqueWords([["loved", "G25"], ["God", "G2316"], ["he loved", "G25"]])).toEqual([["loved", "G25"], ["God", "G2316"]]);
  });
});

describe("subscriptionStart", () => {
  const row = (edition: string, strongs: string) => ({ edition, strongs });
  // Romans 16:27 as the source has it, shortened: the verse, then "to Romans it was written from Corinth".
  const romans = [row("NKO", "G3441=A-DSM"), row("NKO", "G0281=INJ-HEB"), row("K", "G4314=PREP"), row("K", "G4514=N-APM-LG"), row("K", "G1125=V-2API-3S"), row("K", "G0575=PREP"), row("K", "G2882=N-GSF-L")];
  it("finds the KJV's note after an epistle", () => {
    expect(subscriptionStart(romans)).toBe(2);
  });
  it("keeps a KJV-only Amen before it", () => {
    // Ephesians 6:24: "Amen" is the KJV's text, edition K like the note after it.
    expect(subscriptionStart([row("NKO", "G0861=N-DSF"), row("K", "G0281=INJ-HEB"), ...romans.slice(2)])).toBe(2);
  });
  it("finds nothing in an ordinary verse", () => {
    expect(subscriptionStart(romans.slice(0, 2))).toBe(2);
    // "to" in the KJV-only text, with no "it was written": not a note.
    expect(subscriptionStart([row("NKO", "G3441=A-DSM"), row("K", "G4314=PREP"), row("K", "G4514=N-APM-LG")])).toBe(3);
    // A word of the other editions after it: not the end of the book.
    expect(subscriptionStart([...romans, row("NKO", "G0281=INJ-HEB")])).toBe(8);
  });
});

describe("composeEntry", () => {
  it("joins derivation, definition and usage the way e-Sword lays them out", () => {
    expect(composeEntry({ derivation: "from the base of G1380;", definition: "glory (as very apparent), in a wide application (literal or figurative, objective or subjective)", usage: ":--dignity, glory(-ious), honour, praise, worship." }))
      .toBe("From the base of G1380; glory (as very apparent), in a wide application (literal or figurative, objective or subjective): - dignity, glory(-ious), honour, praise, worship.");
  });
  it("takes a Hebrew usage that has no :-- in front", () => {
    expect(composeEntry({ derivation: "from H7306;", definition: "wind; by resemblance breath", usage: "air, anger, blast, breath." }))
      .toBe("From H7306; wind; by resemblance breath: - air, anger, blast, breath.");
  });
  it("reads right with a part missing", () => {
    expect(composeEntry({ derivation: "", definition: "love, i.e. affection", usage: ":--love." })).toBe("Love, i.e. affection: - love.");
    expect(composeEntry({ derivation: "a primitive root;", definition: "", usage: "create." })).toBe("A primitive root: - create.");
    expect(composeEntry({ derivation: "from G25;", definition: "love", usage: "" })).toBe("From G25; love");
    expect(composeEntry({ derivation: "", definition: "", usage: ":--and." })).toBe("And.");
  });
  it("collapses whitespace and never doubles punctuation at a seam", () => {
    expect(composeEntry({ derivation: "from  G1;", definition: " a thing\n of note ", usage: ":-- thing." })).toBe("From G1; a thing of note: - thing.");
    expect(composeEntry({ derivation: "of uncertain affinity", definition: "a thing", usage: "thing." })).toBe("Of uncertain affinity; a thing: - thing.");
    expect(composeEntry({ derivation: "from G1;", definition: "a thing:", usage: ":--thing." })).toBe("From G1; a thing: - thing.");
    expect(composeEntry({ derivation: "from G1;", definition: "bountifully;", usage: ":--liberally." })).toBe("From G1; bountifully: - liberally.");
  });
  it("drops the stray punctuation the source leaves in front of a derivation", () => {
    expect(composeEntry({ derivation: "; from H1004;", definition: "a house", usage: "house." })).toBe("From H1004; a house: - house.");
    expect(composeEntry({ derivation: "' a primitive root;", definition: "", usage: "melt." })).toBe("A primitive root: - melt.");
  });
  it("changes only a lower-case Latin first letter, and keeps an opening bracket", () => {
    expect(composeEntry({ derivation: "(Aramaic) corresponding to H1;", definition: "", usage: "father." })).toBe("(Aramaic) corresponding to H1: - father.");
    expect(composeEntry({ derivation: "ἀγάπη;", definition: "x", usage: "" })).toBe("ἀγάπη; x");
  });
  it("joins what follows the usage after it with a single space", () => {
    expect(composeEntry({ derivation: "from G1;", definition: "love", usage: ":--love.", after: " Compare G2." })).toBe("From G1; love: - love. Compare G2.");
    expect(composeEntry({ derivation: "", definition: "", usage: "", after: "See G2." })).toBe("See G2.");
  });
});
