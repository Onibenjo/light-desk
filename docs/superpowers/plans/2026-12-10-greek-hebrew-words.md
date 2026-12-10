# Greek and Hebrew Words (pull request 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The operator types a Greek or Hebrew word as heard into the desk's box and gets a Mixlr post (transliteration, script, language, Strong's number, meaning) on the clipboard.

**Architecture:** A build script turns Strong's dictionary (plus STEPBible's Hebrew transliterations) into one bundled `src/data/words.json`. The desk fetches it once from a gated, cached route and searches it in the browser with a pure matcher, like the songbook. A single-word input is offered to the matcher before the existing verse lookup; a lone exact match copies at once, anything else shows a candidate list.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Vitest 4, Tailwind 4. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-10-greek-hebrew-words-design.md`. This plan covers pull request 1 only. "Words in this verse" gets its own plan.

## Global Constraints

- Read the relevant guide in `node_modules/next/dist/docs/` before writing any route or component. This Next.js differs from older versions (`AGENTS.md`).
- Never add `Co-Authored-By` or "Generated with" lines to commits.
- No AI anywhere in this feature: not for meanings, not for spellings.
- The meaning is Strong's text verbatim (whitespace collapsed and trimmed only). It cannot be edited in the interface.
- Interface copy follows `docs/ui-copy.md`. Terms: "word", "meaning". Never "concordance" or "lexicon". "Strong's" only as the source name.
- Post format, exactly:
  ```
  agapē (ἀγάπη)
  Greek · Strong's G26
  love, i.e. affection or benevolence
  ```
  Language is `Greek`, `Hebrew` or `Aramaic`. The separator is ` · ` (space, U+00B7, space).
- The line "KJV translates it: …" is shown and never copied.
- Log kind is `word`; label is `<translit> · <id>` (for example `agapē · G26`).
- A data file is committed only after the licence file in its source repository has been read. Allowed: public domain, CC0, CC BY, CC BY-SA. GPL data is not committed.
- Tests: run the affected file first (`npx vitest run tests/<file> --reporter=dot`), the full suite once at the end.
- Work in this worktree on branch `greek-hebrew-words`. Do not touch the main checkout.

## Changes from the spec, found while planning

These are already written back into the spec in the same commit as this plan.

1. **Keys.** The desk returns focus to the box after every copy, so a bare letter key would swallow the first letter of the next word (`charis`, `ochlos`). C and O are replaced:
   - **Enter on an empty box** copies the word on screen again (the next part, if it has parts).
   - **`-` on an empty box** copies the word only ("minus the meaning").
   - **`0` on an empty box**, with the candidate list showing, is "Search verses instead".
   - 1 to 9 pick a candidate, as planned. Every action also has a button and a ⌘K entry.
2. **Where input is classified.** The browser never calls `parseInput` (the server does, and `reference.ts` pulls in the 4 MB KJV). Classification is a new browser-safe `src/lib/wordInput.ts`; `reference.ts` is untouched.
3. **Build script** is `scripts/build-words.mts` (the repo's scripts are `.mts` run by `node`), with its rules in `src/lib/wordBuild.ts` so they can be tested.
4. **Pasted script.** Pasting `ἀγάπη` or `רוּחַ` into the box finds the word too.

## Review Focus

Each line has a test in the task named.

1. **A common English word typed as a one-word description** (`love`, `grace`, `faith`, `peace`, `hope`, `joy`, `mercy`, `blood`, `cross`, `man`) must never copy a Greek or Hebrew word by itself. It may show a list. Task 1, data test.
2. **A letter typed into the empty box while a word is on screen** must type, not fire a shortcut. Task 4.
3. **The words have not loaded, or failed to load.** A single word behaves as today; a Strong's number says so plainly. Task 5.
4. **A meaning longer than the Mixlr limit, including one with no spaces,** splits into parts that are each within the limit, each with the two header lines. Task 3.
5. **Messy input:** `Agápē,`, ` AGAPE `, `g 26`, `G0026`, pasted `ἀγάπη`. Tasks 2 and 4.

## File Structure

| File | Responsibility |
| --- | --- |
| `src/lib/wordTypes.ts` (new) | The `Word` type. Nothing else. |
| `src/lib/wordBuild.ts` (new) | Rules that turn raw dictionary entries into `Word[]`. Pure. |
| `scripts/build-words.mts` (new) | Reads downloaded sources, calls `wordBuild`, writes `src/data/words.json`. |
| `src/data/words.json` (new, generated, committed) | Every word. |
| `src/data/wordAliases.json` (new) | Preachers' spellings → Strong's id. |
| `src/lib/wordSources.ts` (new) | Source names, URLs and licences, for `/diag`. |
| `src/lib/wordSearch.ts` (new) | Normalising, index, ranked search. Pure. |
| `src/lib/wordFormat.ts` (new) | The post, word only, splitting into parts. Pure. |
| `src/lib/wordInput.ts` (new) | Is this input a Strong's number or a single word? Which key does what? Pure, browser-safe. |
| `src/app/api/words/route.ts` (new) | Serves `words.json`, gated, compressed, with an ETag. |
| `src/app/useWords.ts` (new) | Loads the words once; exposes `ready`, `search`, `byId`. |
| `src/app/PostPreview.tsx` (new, moved out of `page.tsx`) | The existing preview, exported. |
| `src/app/WordCard.tsx`, `src/app/WordCandidates.tsx` (new) | The word on screen; the candidate list. |
| `src/app/page.tsx` (modify) | Route word input to the word flow; keys; palette entries; log. |
| `src/app/diag/page.tsx`, `src/lib/whatsNew.ts`, `docs/ui-copy.md`, `PRODUCT.md`, `README.md` (modify) | Credits, the note, terms, product description. |

---

### Task 1: The word data

**Files:**
- Create: `src/lib/wordTypes.ts`, `src/lib/wordBuild.ts`, `scripts/build-words.mts`, `src/data/words.json`, `src/data/wordAliases.json`, `src/lib/wordSources.ts`
- Modify: `.gitignore` (ignore `scripts/.words-src/`)
- Test: `tests/wordBuild.test.ts`, `tests/wordsData.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // src/lib/wordTypes.ts
  export type WordLang = "Greek" | "Hebrew" | "Aramaic";
  export type Word = {
    id: string;       // "G26", "H7307": letter + number, no leading zeros
    lang: WordLang;
    script: string;   // "ἀγάπη"
    translit: string; // posted: "agapē"
    strongs: string;  // Strong's own transliteration, a search key only
    meaning: string;  // Strong's definition
    kjv: string;      // KJV usage, shown, never posted; may be ""
    count: number;    // occurrences in the Bible; 0 when unknown
  };

  // src/lib/wordBuild.ts
  export type RawEntry = { id: string; lang: WordLang; script: string; translit: string; meaning: string; kjv: string };
  export function postedGreek(strongsTranslit: string): string;
  export function tidy(text: string): string;
  export function buildWords(raw: RawEntry[], hebrewTranslit: Record<string, string>, counts: Record<string, number>): Word[];

  // src/lib/wordSources.ts
  export type WordSource = { name: string; provides: string; url: string; licence: string };
  export const WORD_SOURCES: WordSource[];
  ```
- `src/data/wordAliases.json` is `Record<string, string>`, lower-case spelling → id.

- [ ] **Step 1: Read the licences and choose the sources.** Download candidates into `scripts/.words-src/` (git-ignored). Read each repository's own licence file, not a summary.
  - Strong's: prefer `openscriptures/strongs` (`greek/strongs-greek-dictionary.js`, `hebrew/strongs-hebrew-dictionary.js`). If its licence is GPL or unclear, use the CC0 XML from `morphgnt/strongs-dictionary-xml` for Greek and the Open Scriptures `HebrewLexicon` Strong's XML for Hebrew.
  - Hebrew transliteration: `STEPBible/STEPBible-Data`, file `TBESH - … - CC BY.txt`. Use it only if it is CC BY and has a transliteration column; otherwise pass `{}` and Hebrew keeps Strong's spelling.
  - Counts: a Strong's-tagged text that is public domain, CC0 or CC BY (for example Open Scriptures `morphhb` for Hebrew and a Strong's-tagged Textus Receptus or Byzantine text for Greek). If none qualifies, pass `{}`; every count is 0.
  - Record what was chosen in `WORD_SOURCES` (name, what it provides, URL, licence as stated in the file).
  - **Stop and report** if no Strong's source meets the licence rule.

- [ ] **Step 2: Write the failing tests** in `tests/wordBuild.test.ts`:

```ts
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
```

- [ ] **Step 3: Run it.** `npx vitest run tests/wordBuild.test.ts --reporter=dot`. Expected: FAIL, module not found.

- [ ] **Step 4: Implement `src/lib/wordTypes.ts` and `src/lib/wordBuild.ts`.** `postedGreek`: NFD, remove combining acute (U+0301), grave (U+0300), circumflex (U+0302) and perispomeni (U+0342), keep the macron (U+0304), NFC. Output is sorted by language letter then number.

- [ ] **Step 5: Run it.** Expected: PASS.

- [ ] **Step 6: Write `scripts/build-words.mts`.** It reads the files chosen in Step 1 from `scripts/.words-src/`, maps each source entry to a `RawEntry` (Aramaic from the Hebrew dictionary's language marker), calls `buildWords`, writes `src/data/words.json` as one compact line per entry, and prints the totals per language and how many entries used the KJV fallback. Run it with the same `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON` form as `db:backup`; add `"words:build"` to `package.json` scripts.

- [ ] **Step 7: Write `src/data/wordAliases.json`:**

```json
{
  "zoe": "G2222", "rhema": "G4487", "chesed": "H2617", "hesed": "H2617",
  "sozo": "G4982", "exousia": "G1849", "dunamis": "G1411", "shalom": "H7965",
  "ruach": "H7307", "pneuma": "G4151", "logos": "G3056", "charis": "G5485",
  "pistis": "G4102", "doxa": "G1391", "kabod": "H3519"
}
```

- [ ] **Step 8: Run the build and write the data test** `tests/wordsData.test.ts` (it uses Task 2's search for the last case; write that case now as `it.todo` and fill it in at the end of Task 2):

```ts
import { describe, it, expect } from "vitest";
import words from "../src/data/words.json";
import aliases from "../src/data/wordAliases.json";
import type { Word } from "../src/lib/wordTypes";

const all = words as Word[];
const byId = new Map(all.map((w) => [w.id, w]));

describe("words.json", () => {
  it("has both testaments' worth of entries", () => {
    expect(all.filter((w) => w.lang === "Greek").length).toBeGreaterThan(5000);
    expect(all.filter((w) => w.lang !== "Greek").length).toBeGreaterThan(8000);
    expect(all.some((w) => w.lang === "Aramaic")).toBe(true);
  });
  it("has the words the spec names", () => {
    expect(byId.get("G26")).toMatchObject({ lang: "Greek", script: "ἀγάπη", translit: "agapē" });
    expect(byId.get("G26")!.meaning).toMatch(/^love/);
    expect(byId.get("H7307")).toMatchObject({ lang: "Hebrew", script: "רוּחַ" });
  });
  it("has no empty field that is posted", () => {
    for (const w of all) expect(w.script && w.translit && w.meaning, w.id).toBeTruthy();
  });
  it("points every alias at a real word", () => {
    for (const [spelling, id] of Object.entries(aliases)) expect(byId.has(id), `${spelling} → ${id}`).toBe(true);
    expect(byId.get("G2222")!.script).toBe("ζωή");
    expect(byId.get("H7965")!.script).toBe("שָׁלוֹם");
  });
  it.todo("never gives a lone exact match for a common English word");
});
```

Run: `npx vitest run tests/wordsData.test.ts --reporter=dot`. Expected: PASS, one todo. If an alias points at the wrong word, fix the alias, not the test.

- [ ] **Step 9: Commit.**

```bash
git add src/lib/wordTypes.ts src/lib/wordBuild.ts src/lib/wordSources.ts scripts/build-words.mts src/data/words.json src/data/wordAliases.json tests/wordBuild.test.ts tests/wordsData.test.ts package.json .gitignore
git commit -m "Bundle Strong's Greek and Hebrew words"
```

---

### Task 2: Matching

**Files:**
- Create: `src/lib/wordSearch.ts`
- Test: `tests/wordSearch.test.ts`; fill in the todo in `tests/wordsData.test.ts`

**Interfaces:**
- Consumes: `Word` from `src/lib/wordTypes.ts`.
- Produces:
  ```ts
  export type WordRank = "exact" | "prefix" | "close";
  export type WordMatch = { word: Word; rank: WordRank };
  export type WordIndex; // opaque
  export const WORD_LIMIT = 9;
  export function normalizeWord(s: string): string;
  export function buildWordIndex(words: Word[], aliases: Record<string, string>): WordIndex;
  export function wordById(index: WordIndex, id: string): Word | null; // accepts "g26", "G0026"
  /** `exact` is set only when exactly one word is an exact match. */
  export function searchWords(index: WordIndex, input: string, limit?: number): { matches: WordMatch[]; exact: Word | null };
  ```

- [ ] **Step 1: Write the failing tests:**

```ts
import { describe, it, expect } from "vitest";
import { normalizeWord, buildWordIndex, searchWords, wordById } from "../src/lib/wordSearch";
import type { Word } from "../src/lib/wordTypes";

const w = (id: string, translit: string, over: Partial<Word> = {}): Word => ({ id, lang: id[0] === "G" ? "Greek" : "Hebrew", script: "x", translit, strongs: translit, meaning: "m", kjv: "", count: 0, ...over });

const WORDS = [
  w("G26", "agapē", { strongs: "agápē", script: "ἀγάπη", count: 116 }),
  w("G25", "agapaō", { strongs: "agapáō", count: 143 }),
  w("G1411", "dynamis", { strongs: "dýnamis", count: 120 }),
  w("H7307", "ruach", { strongs: "rûwach", script: "רוּחַ", count: 378 }),
  w("H7453", "rea", { strongs: "rêaʻ", count: 188 }),
  w("G3056", "logos", { count: 330 }),
  w("G3057", "logchē", { count: 1 }),
  w("G9001", "bara"), w("H1254", "bara", { count: 54 }),
];
const index = buildWordIndex(WORDS, { dunamis: "G1411" });
const ids = (input: string) => searchWords(index, input).matches.map((m) => `${m.word.id}:${m.rank}`);

describe("normalizeWord", () => {
  it("drops case, accents, marks and punctuation", () => {
    expect(normalizeWord(" Agápē, ")).toBe("agape");
    expect(normalizeWord("rêaʻ")).toBe("rea");
  });
  it("folds sound-alikes", () => {
    expect(normalizeWord("Roo-akh")).toBe("ruah");
    expect(normalizeWord("ruach")).toBe("ruah");
    expect(normalizeWord("doonamis")).toBe("dunamis");
    expect(normalizeWord("phileo")).toBe("fileo");
    expect(normalizeWord("tzedek")).toBe("tsedek");
    expect(normalizeWord("charis")).toBe("haris");
    expect(normalizeWord("sabbath")).toBe("sabath");
  });
});

describe("searchWords", () => {
  it("finds a lone exact match", () => {
    const r = searchWords(index, "agape");
    expect(r.exact?.id).toBe("G26");
    expect(r.matches[0]).toMatchObject({ rank: "exact" });
  });
  it("ranks exact, then starts-with, then close", () => {
    expect(ids("agape")).toEqual(["G26:exact", "G25:close"]);
    expect(ids("log")).toEqual(["G3056:prefix", "G3057:prefix"]);
  });
  it("breaks ties by how often the word occurs", () => {
    expect(ids("log")[0]).toBe("G3056:prefix");
  });
  it("treats an alias as exact", () => {
    expect(searchWords(index, "doonamis").exact?.id).toBe("G1411");
  });
  it("finds a close spelling without calling it exact", () => {
    const r = searchWords(index, "ruak");
    expect(r.exact).toBeNull();
    expect(r.matches[0].word.id).toBe("H7307");
  });
  it("gives no lone match when two words are exact", () => {
    const r = searchWords(index, "bara");
    expect(r.exact).toBeNull();
    expect(r.matches.map((m) => m.word.id)).toEqual(["H1254", "G9001"]);
  });
  it("finds a word by its pasted script, marks or not", () => {
    expect(searchWords(index, "ἀγάπη").exact?.id).toBe("G26");
    expect(searchWords(index, "αγαπη").exact?.id).toBe("G26");
    expect(searchWords(index, "רוח").exact?.id).toBe("H7307");
  });
  it("returns nothing for no match or empty input", () => {
    expect(searchWords(index, "zzzzqqq")).toEqual({ matches: [], exact: null });
    expect(searchWords(index, " ")).toEqual({ matches: [], exact: null });
  });
  it("does not prefix-match on fewer than three letters", () => {
    expect(ids("lo")).toEqual([]);
  });
  it("caps the list at nine", () => {
    const many = buildWordIndex(Array.from({ length: 20 }, (_, i) => w(`G${i + 1}`, `kata${"abcdefghijklmnopqrst"[i]}`)), {});
    expect(searchWords(many, "kata").matches).toHaveLength(9);
  });
});

describe("wordById", () => {
  it("accepts sloppy ids", () => {
    expect(wordById(index, "g26")?.id).toBe("G26");
    expect(wordById(index, "G0026")?.id).toBe("G26");
    expect(wordById(index, "G99999")).toBeNull();
  });
});
```

- [ ] **Step 2: Run it.** `npx vitest run tests/wordSearch.test.ts --reporter=dot`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `src/lib/wordSearch.ts`.**
  - `normalizeWord`: lower-case, NFD, drop everything that is not `a`–`z`, then in this order: `oo`→`u`, `kh`→`h`, `ch`→`h`, `ph`→`f`, `tz`→`ts`, `c`→`k`, `w`→`v`, runs of one letter → one.
  - Keys per word: `normalizeWord(translit)`, `normalizeWord(strongs)`, each alias pointing at it (normalised). Script key: the script NFD with combining marks removed, lower-cased; an input containing any non-Latin letter is compared against script keys only, exact only.
  - Close: Levenshtein distance ≤ 1 when the normalised input has five letters or fewer, ≤ 2 otherwise; skip keys whose length differs by more than the allowance. A word's rank is its best key's rank.
  - Order: rank, then `count` descending, then `id`.
  - An input that normalises to fewer than two letters returns nothing.

- [ ] **Step 4: Run it.** Expected: PASS.

- [ ] **Step 5: Fill in the data test's todo** in `tests/wordsData.test.ts`:

```ts
it("never gives a lone exact match for a common English word", () => {
  const index = buildWordIndex(all, aliases);
  for (const q of ["love", "grace", "faith", "peace", "hope", "joy", "mercy", "blood", "cross", "man"]) {
    expect(searchWords(index, q).exact, q).toBeNull();
  }
  expect(searchWords(index, "agape").exact?.id).toBe("G26");
  expect(searchWords(index, "ruach").exact?.id).toBe("H7307");
});
```

Run both test files. If an English word does have a lone exact match in the real data (`man` is the likely one), add a `COMMON_ENGLISH` set to `wordSearch.ts` holding exactly the failing words; for an input in that set `exact` is always `null`, so the list shows instead. Do not weaken the test.

- [ ] **Step 6: Check speed.** In the same data test, assert `searchWords(index, "doonamiss")` over the real data takes under 100 ms (`performance.now()`).

- [ ] **Step 7: Commit.**

```bash
git add src/lib/wordSearch.ts tests/wordSearch.test.ts tests/wordsData.test.ts
git commit -m "Match a word typed by ear against the bundled words"
```

---

### Task 3: The post

**Files:**
- Create: `src/lib/wordFormat.ts`
- Test: `tests/wordFormat.test.ts`

**Interfaces:**
- Consumes: `Word`; `MAX_MESSAGE_CHARS` from `src/lib/format.ts`.
- Produces:
  ```ts
  /** Lines 1 and 2. */
  export function wordHeader(word: Word, reference?: string): string;
  /** The log label: "agapē · G26". */
  export function wordLabel(word: Word): string;
  /** The post as parts, each within `max`; one part when it fits. */
  export function wordParts(word: Word, opts?: { reference?: string; max?: number }): string[];
  /** Lines 1 and 2 only. */
  export function wordOnly(word: Word, reference?: string): string;
  ```
  `reference` is unused by the desk in this pull request; it is here so pull request 2 changes no signatures.

- [ ] **Step 1: Write the failing tests:**

```ts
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
```

- [ ] **Step 2: Run it.** `npx vitest run tests/wordFormat.test.ts --reporter=dot`. Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/wordFormat.ts`.** Split the meaning at spaces, greedily, to fill each part; cut mid-run only when a single run is longer than the room left after the header. Default `max` is `MAX_MESSAGE_CHARS`.

- [ ] **Step 4: Run it.** Expected: PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/wordFormat.ts tests/wordFormat.test.ts
git commit -m "Format a word as a Mixlr post"
```

---

### Task 4: Reading the box and the keys

**Files:**
- Create: `src/lib/wordInput.ts`
- Test: `tests/wordInput.test.ts`

**Interfaces:**
- Consumes: `findBook` from `src/lib/books.ts`, `findTranslation` from `src/lib/translations.ts`. Must not import `src/lib/reference.ts` (it bundles the KJV).
- Produces:
  ```ts
  export type WordQuery = { kind: "strongs"; id: string } | { kind: "word"; text: string };
  /** Null means: not a word lookup, treat the input as today. */
  export function wordQuery(input: string): WordQuery | null;

  export type WordKeyAction =
    | { type: "pick"; index: number }   // 0-based
    | { type: "verses" }                 // search verses instead
    | { type: "again" }                  // copy the word on screen again
    | { type: "wordOnly" };
  /** Keys that act on the word flow. Only ever fires with the box empty. */
  export function wordKeyAction(key: string, ctx: { inputEmpty: boolean; showing: "card" | "list" | null; count: number }): WordKeyAction | null;
  ```

- [ ] **Step 1: Write the failing tests:**

```ts
import { describe, it, expect } from "vitest";
import { wordQuery, wordKeyAction } from "../src/lib/wordInput";

describe("wordQuery", () => {
  it("reads Strong's numbers", () => {
    expect(wordQuery("G26")).toEqual({ kind: "strongs", id: "G26" });
    expect(wordQuery(" h7307 ")).toEqual({ kind: "strongs", id: "H7307" });
    expect(wordQuery("g 26")).toEqual({ kind: "strongs", id: "G26" });
    expect(wordQuery("G0026")).toEqual({ kind: "strongs", id: "G26" });
  });
  it("reads a single word", () => {
    expect(wordQuery("agape")).toEqual({ kind: "word", text: "agape" });
    expect(wordQuery(" Agápē, ")).toEqual({ kind: "word", text: "Agápē" });
    expect(wordQuery("roo-akh")).toEqual({ kind: "word", text: "roo-akh" });
    expect(wordQuery("ἀγάπη")).toEqual({ kind: "word", text: "ἀγάπη" });
  });
  it("leaves references, book names and translation codes alone", () => {
    for (const q of ["rom 8 28", "john", "jude", "ruth", "amp", "tpt", "1cor13v4", "ps23", "john3"]) expect(wordQuery(q), q).toBeNull();
  });
  it("leaves descriptions and nothing alone", () => {
    for (const q of ["walk on snakes", "agape love", "", "  ", "a", "26"]) expect(wordQuery(q), q).toBeNull();
  });
});

describe("wordKeyAction", () => {
  const list = { inputEmpty: true, showing: "list" as const, count: 4 };
  const card = { inputEmpty: true, showing: "card" as const, count: 0 };
  it("picks a candidate by number", () => {
    expect(wordKeyAction("1", list)).toEqual({ type: "pick", index: 0 });
    expect(wordKeyAction("4", list)).toEqual({ type: "pick", index: 3 });
    expect(wordKeyAction("5", list)).toBeNull();
    expect(wordKeyAction("0", list)).toEqual({ type: "verses" });
  });
  it("copies again and word only from the card", () => {
    expect(wordKeyAction("Enter", card)).toEqual({ type: "again" });
    expect(wordKeyAction("-", card)).toEqual({ type: "wordOnly" });
    expect(wordKeyAction("1", card)).toBeNull();
  });
  it("never takes a letter", () => {
    for (const k of ["c", "o", "w", "a", "C", "O"]) {
      expect(wordKeyAction(k, card), k).toBeNull();
      expect(wordKeyAction(k, list), k).toBeNull();
    }
  });
  it("does nothing once the operator has typed, or with nothing showing", () => {
    expect(wordKeyAction("Enter", { ...card, inputEmpty: false })).toBeNull();
    expect(wordKeyAction("1", { ...list, inputEmpty: false })).toBeNull();
    expect(wordKeyAction("Enter", { inputEmpty: true, showing: null, count: 0 })).toBeNull();
    expect(wordKeyAction("-", { inputEmpty: true, showing: null, count: 0 })).toBeNull();
  });
});
```

- [ ] **Step 2: Run it.** `npx vitest run tests/wordInput.test.ts --reporter=dot`. Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/wordInput.ts`.**
  - Strong's: `/^([gh])\s?0*(\d{1,4})$/i` on the trimmed input.
  - Single word: trim, strip leading and trailing punctuation, then it must match `/^[\p{L}\p{M}'’-]{2,}$/u` (so no digits, no spaces), must not be a book (`findBook`) and must not be a translation code (`findTranslation`).

- [ ] **Step 4: Run it.** Expected: PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/wordInput.ts tests/wordInput.test.ts
git commit -m "Tell a word lookup from a reference, and name its keys"
```

---

### Task 5: Serving and loading the words

**Files:**
- Create: `src/app/api/words/route.ts`, `src/app/useWords.ts`
- Test: `tests/wordsRoute.test.ts`, `tests/useWords.test.ts`

**Interfaces:**
- Consumes: `gate` from `src/lib/sessionGate.ts`; `buildWordIndex`, `searchWords`, `wordById` (Task 2).
- Produces:
  ```ts
  // GET /api/words → 200 { words: Word[], aliases: Record<string, string> }
  //   compressed, with ETag and 304, in the manner of src/app/api/songs/all/route.ts
  //   401 "locked" without a session

  // src/app/useWords.ts
  export type WordsState = "loading" | "ready" | "failed";
  /** Pure loader, so the hook stays thin. Throws on a bad response. */
  export async function fetchWordIndex(fetcher?: typeof fetch): Promise<WordIndex>;
  export function useWords(): {
    state: WordsState;
    search: (input: string) => { matches: WordMatch[]; exact: Word | null } | null; // null when not ready
    byId: (id: string) => Word | null;                                              // null when not ready
    retry: () => void;                                                              // no-op unless failed
  };
  ```

- [ ] **Step 1: Write the failing route test** `tests/wordsRoute.test.ts`, following `tests/lockedRoute.test.ts` for the no-session case (same `next/headers` mock and PIN env):

```ts
it("answers 401 locked without a session", async () => {
  const route = await import("../src/app/api/words/route");
  const res = await route.GET(new Request("http://localhost/api/words"));
  expect(res.status).toBe(401);
});
```

Add a second case with `gate` mocked to return a session (`vi.doMock("../src/lib/sessionGate", …)`): status 200, body has `words.length > 13000` and `aliases.zoe === "G2222"`, an `ETag` header is set, and a second request with `If-None-Match` set to that ETag answers 304.

- [ ] **Step 2: Write the failing loader test** `tests/useWords.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { fetchWordIndex } from "../src/app/useWords";
import { searchWords } from "../src/lib/wordSearch";

const body = { words: [{ id: "G26", lang: "Greek", script: "ἀγάπη", translit: "agapē", strongs: "agápē", meaning: "love", kjv: "", count: 1 }], aliases: {} };
const ok = (async () => new Response(JSON.stringify(body))) as typeof fetch;

describe("fetchWordIndex", () => {
  it("builds a searchable index from the route's body", async () => {
    expect(searchWords(await fetchWordIndex(ok), "agape").exact?.id).toBe("G26");
  });
  it("throws on a refusal, a network error or a body it can't read", async () => {
    await expect(fetchWordIndex((async () => new Response("", { status: 401 })) as typeof fetch)).rejects.toThrow();
    await expect(fetchWordIndex((async () => { throw new Error("offline"); }) as typeof fetch)).rejects.toThrow();
    await expect(fetchWordIndex((async () => new Response("{}")) as typeof fetch)).rejects.toThrow();
  });
});
```

- [ ] **Step 3: Run both.** Expected: FAIL.

- [ ] **Step 4: Implement the route.** Read the Next.js route-handler guide first. Import `words.json` and `wordAliases.json`; build the compressed body once per process and encoding; `Cache-Control: private, max-age=0, must-revalidate`.

- [ ] **Step 5: Implement `useWords`.** It starts `fetchWordIndex` once after mount (deferred with `requestIdleCallback` where available, else a 1 s timeout, so it never competes with the first verse). `retry` starts it again only from `failed`.

- [ ] **Step 6: Run both.** Expected: PASS.

- [ ] **Step 7: Commit.**

```bash
git add src/app/api/words/route.ts src/app/useWords.ts tests/wordsRoute.test.ts tests/useWords.test.ts
git commit -m "Serve the words once and search them on the device"
```

---

### Task 6: The desk

**Files:**
- Create: `src/app/PostPreview.tsx`, `src/app/WordCard.tsx`, `src/app/WordCandidates.tsx`
- Modify: `src/app/page.tsx` (`PostPreview` at about line 78 moves out; `onSubmit` about 531; `onKeyDown` about 545; the document key handler about 566; the palette list about 650; `idle` about 728; the placeholder about 980; the results area about 1072–1243)
- Test: `tests/wordCard.test.tsx`, `tests/wordCandidates.test.tsx` (render the way `tests/messageView.test.tsx` does)

**Interfaces:**
- Consumes: `useWords` (Task 5); `wordQuery`, `wordKeyAction` (Task 4); `wordParts`, `wordOnly`, `wordHeader`, `wordLabel` (Task 3); `WordMatch`, `Word`; the page's existing `copyTracked`, `showToast`, `logSend`, `fail`, `lookup`, `describe`, `refocus`.
- Produces:
  ```ts
  // WordCard.tsx
  export function WordCard(props: {
    word: Word;
    parts: string[];          // wordParts(word)
    copiedPart: number | null; // which part is on the clipboard; null after a word-only copy or a failed copy
    onCopyPart: (i: number) => void;
    onCopyWordOnly: () => void;
  }): JSX.Element;

  // WordCandidates.tsx
  export function WordCandidates(props: {
    query: string;            // as typed
    matches: WordMatch[];
    onPick: (word: Word) => void;
    onSearchVerses: () => void;
  }): JSX.Element;
  ```

- [ ] **Step 1: Move `PostPreview` to `src/app/PostPreview.tsx`** and export it, unchanged. Run `npx vitest run --reporter=dot` and `npx tsc --noEmit`. Expected: both clean. Commit: `Move the post preview into its own file`.

- [ ] **Step 2: Write the failing component tests.**

`tests/wordCard.test.tsx`, with `agape` as in Task 3:
  - the markup contains `agapē (ἀγάπη)`, `Greek · Strong's G26` and the meaning;
  - it contains `KJV translates it: love, charity`; with `kjv: ""` that line is absent;
  - it has buttons named `Copy again` and `Copy word only`;
  - with two parts it has buttons `Copy part 1` and `Copy part 2` and no `Copy again`.

`tests/wordCandidates.test.tsx`, with two matches and `query="doonamis"`:
  - rows show `1` and `2`, each with transliteration, script, language and the meaning;
  - the last row reads `Search verses for “doonamis” instead` and shows `0`;
  - a meaning longer than 80 characters is cut with `…`.

- [ ] **Step 3: Run them.** Expected: FAIL.

- [ ] **Step 4: Implement `WordCard` and `WordCandidates`.** `WordCard` renders each part through `PostPreview` with `header={wordHeader(word)}`, the buttons as its children, and the KJV line under the first part, styled as muted secondary text. Follow the existing candidates block and buttons in `page.tsx` for classes and 44 px targets; the candidate rows are buttons. Key hints (`↵`, `-`, digits) are shown the way existing hints are, hidden on touch.

- [ ] **Step 5: Run them.** Expected: PASS.

- [ ] **Step 6: Wire the page.** State: `wordView: null | { kind: "card"; word: Word; copiedPart: number | null } | { kind: "list"; query: string; matches: WordMatch[] }`. Showing a word clears `result`, `candidates` and `chapter`; a verse lookup, a description search and Escape clear `wordView`. `idle` also requires `!wordView`.

  `onSubmit`, in this order:
  1. Empty box: if `wordKeyAction("Enter", …)` gives `again`, copy the next part (the part after `copiedPart`, wrapping to the first; part 1 when `copiedPart` is null) and stop. Otherwise return, as today.
  2. The existing translation-code branch, unchanged.
  3. `const wq = wordQuery(q)`:
     - `strongs`: `words.byId(id)`. Found: show and copy it. Not ready: `words.retry()` and `fail` with `The words haven't loaded — check the connection and try again`. Ready but missing: `fail` with `No word has the number ${id}`.
     - `word`: `words.search(text)`. `null` (not ready): `words.retry()`, then `lookup(q)` as today. `exact`: show and copy it. Matches without `exact`: show the list, clear the box, copy nothing. No matches: `lookup(q)` as today.
  4. Otherwise `lookup(q)`.

  Show and copy a word: `copyTracked(parts[0], label)` where `label` is `wordLabel(word)`, plus ` · part 1 of N` when N > 1; set `copiedPart`; clear the box; `refocus()`; then log and toast:
  - log: `logSend("word", wordLabel(word), <text copied>, { strongs: word.id, wordOnly: false })`; a later part adds `part: i + 1`; a word-only copy logs `wordOnly: true`.
  - toasts: `Copied agapē — paste in Mixlr`; with parts `Copied agapē part 1 of 2 — paste in Mixlr, then copy part 2`; word only `Copied agapē, word only — paste in Mixlr`. A failed copy uses the page's existing copy-failure path.

  Keys: in `onKeyDown` and in the document handler (verses tab only, as the existing verse keys are), call `wordKeyAction(e.key, { inputEmpty: input === "", showing: wordView?.kind ?? null, count: matches.length })` before the existing verse keys, and on an action `preventDefault` and run it. `Enter` is handled in `onSubmit` only, not in the key handlers. `verses` runs `describe(query)`.

  Palette: when a card is showing, add `Copy the word again` and `Copy word only` under a group named by `wordLabel(word)`.

  Placeholder: `rom 8 28  ·  agape  ·  or describe it`.

- [ ] **Step 7: Check by hand.** `npm run dev`, unlock, then on the verses tab:

  | Type | Expect |
  | --- | --- |
  | `agape` ↵ | card, toast "Copied agapē — paste in Mixlr", clipboard holds the three lines |
  | ↵ on the empty box | copied again |
  | `-` | clipboard holds two lines |
  | `charis` ↵ | the `c` types; a new card |
  | `doonamiss` ↵ | list; nothing copied; `1` copies; `0` runs the verse search |
  | `G26` ↵, `h7307` ↵ | cards |
  | `G99999` ↵ | "No word has the number G99999" |
  | `john` ↵, `amp` ↵, `rom 8 28` ↵, `walk on snakes` ↵ | exactly as before |
  | Esc | card gone, idle desk |

  Then the same on a phone-width window with touch: buttons, no key hints. Check `/log` shows the `word` rows and copies them again.

- [ ] **Step 8: Run** `npx vitest run --reporter=dot`, `npx tsc --noEmit`, `npm run lint`. Expected: clean.

- [ ] **Step 9: Commit.**

```bash
git add src/app/WordCard.tsx src/app/WordCandidates.tsx src/app/page.tsx tests/wordCard.test.tsx tests/wordCandidates.test.tsx
git commit -m "Look up a Greek or Hebrew word from the desk's box"
```

---

### Task 7: Credits, copy and the note

**Files:**
- Modify: `src/app/diag/page.tsx`, `src/lib/whatsNew.ts`, `docs/ui-copy.md`, `PRODUCT.md`, `README.md`, `src/app/HowItWorks.tsx` (only if it lists what the box accepts)
- Test: whichever existing tests cover the files touched (`tests/howItWorks.test.tsx`)

**Interfaces:**
- Consumes: `WORD_SOURCES` (Task 1).

- [ ] **Step 1: `/diag`.** Add a section headed `Words`, in the style of the existing `Settings` and `Results` sections: one row per `WORD_SOURCES` entry (name as a link, what it provides, licence), under the sentence `Greek and Hebrew words come from these sources.`

- [ ] **Step 2: What's New.** Replace `WHATS_NEW` with:

```ts
export const WHATS_NEW: WhatsNewNote = {
  id: "words-2026-12",
  text: "New: Greek and Hebrew words — type the word as you hear it (agape, ruach) and its meaning is copied for Mixlr.",
};
```

- [ ] **Step 3: `docs/ui-copy.md`.** Under Terms add `word`, `meaning` (as in the spec), and the rule that the interface never says "concordance" or "lexicon". Under Recurring labels add `Copy word only` and `Search verses for “…” instead`.

- [ ] **Step 4: `PRODUCT.md` and `README.md`.** In `PRODUCT.md` add a Capabilities bullet (what is typed, what is copied, Strong's bundled offline, no AI), add `-` to the key list, and add `src/data/words.json` under Evidence on Hand. In `README.md` add the feature where verses are described and `npm run words:build` where scripts are listed. If the Mixlr paste test in the spec's Open risks has not been done, say so in the pull request description, not in these files.

- [ ] **Step 5: Run the full suite and the build.** `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`. Expected: all clean.

- [ ] **Step 6: Commit.**

```bash
git add src/app/diag/page.tsx src/lib/whatsNew.ts docs/ui-copy.md PRODUCT.md README.md src/app/HowItWorks.tsx tests
git commit -m "Credit the word sources and describe the word lookup"
```
