# Words in This Verse (pull request 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With a verse on screen, one key lists the Greek or Hebrew words behind it, and picking one copies that word's post with the reference on line 2.

**Architecture:** The build script gains a second output, `src/data/verseWords.json`, made from the STEPBible per-verse texts already downloaded for the word counts. A gated route serves one verse's words at a time. The desk shows them in a panel, resolves each id against the words it already holds, and copies through the existing word card.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Vitest 4. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-10-greek-hebrew-words-design.md`, section "Words in this verse". Pull request 1 is merged; read `src/lib/wordInput.ts`, `src/lib/wordRoute.ts`, `src/lib/wordFormat.ts`, `src/app/useWords.ts`, `src/app/WordCard.tsx`, `src/app/WordCandidates.tsx` and the word flow in `src/app/page.tsx` before changing them.

## Global Constraints

- Read the relevant guide in `node_modules/next/dist/docs/` before writing a route or component. If it is unreadable (a deny rule), do not work around it; follow the repo's existing patterns and say so.
- Never add `Co-Authored-By` or "Generated with" lines to commits.
- No AI anywhere in this feature.
- Nothing is copied without a choice: opening the panel copies nothing; only picking a row copies.
- No letter key ever acts. Keys fire only with the box empty.
- The post picked from a verse is exactly `wordParts(word, { reference })`: line 2 reads `Greek · Strong's G26 · John 3:16`. The reference is one verse, `<Book name> <chapter>:<verse>`, never a range.
- The meaning is Strong's text from `words.json`. STEPBible's own meanings are not used; only its per-word English gloss, as the row's label.
- Interface copy follows `docs/ui-copy.md`. The panel is called **Words in this verse**. Never "concordance", "lexicon" or "interlinear".
- Data licence: STEPBible TAGNT and TAHOT, CC BY 4.0, already credited on `/diag`.
- Tests: run the affected file first (`npx vitest run tests/<file> --reporter=dot`), the full suite once at the end. Do not start a dev server; do not read or copy any `.env` file.

## Changes from the spec, decided while planning

Written back into the spec in the same commit as this plan.

1. **Source.** The spec named a KJV tagged with Strong's numbers, licence unconfirmed. This plan uses STEPBible's TAGNT (Greek) and TAHOT (Hebrew) instead: CC BY 4.0, already downloaded and pinned for the counts, and already in English verse numbering. Each row's English is STEPBible's word-for-word gloss (`loved`, `he created`), not the KJV's wording.
2. **Key.** `.` on the empty box opens the panel; `.` again shows the next nine; Escape closes it. `←` and `→` step through the verses of a passage. 1 to 9 pick.
3. **Coming back.** After a pick the word card replaces the panel. `.` on the empty box, with that card showing, reopens the panel on the same verse, so a second word from the same verse is two keys.

## Review Focus

Each line has a test in the task named.

1. **A verse whose Hebrew numbering differs from English** (Psalm 51:1 in English is 51:3 in Hebrew) lists the right words. Task 1.
2. **A verse the modern Greek text omits but the KJV has** (Acts 8:37, Matthew 17:21) still lists words. Task 1.
3. **`.` typed as part of a reference** (`john 3.16`) types; it only acts on an empty box. Task 2.
4. **The panel's request fails or the device is locked**: the panel says so in the desk's existing failure words and copies nothing; a slow answer for a verse the operator has since left is ignored. Task 2.
5. **A whole chapter on screen** (`ps 23`) starts at verse 1 and steps to the last verse and no further. Task 2.

---

### Task 1: The words of each verse

**Files:**
- Create: `src/lib/verseWords.ts`, `src/data/verseWords.json`, `src/app/api/words/verse/route.ts`
- Modify: `scripts/build-words.mts`, `src/lib/wordBuild.ts`, `src/lib/wordSources.ts` (the two STEPBible entries' `provides`), `README.md` ("Rebuilding the words": the second output)
- Test: `tests/wordBuild.test.ts`, `tests/verseWordsData.test.ts`, `tests/verseWordsRoute.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // src/lib/verseWords.ts — pure, browser-safe
  export type VerseWord = [gloss: string, id: string];        // ["loved", "G25"]
  export type VerseWords = VerseWord[][][][];                   // [book][chapter-1][verse-1] → words; same indexing as kjv.json and BOOKS
  export function wordsOfVerse(data: VerseWords, book: number, chapter: number, verse: number): VerseWord[]; // [] when absent

  // src/lib/wordBuild.ts
  export const SKIP_IN_VERSE: ReadonlySet<string>;             // G3588 (the article), G2532 (kai), G1161 (de), H853 (the object marker)
  export function cleanGloss(raw: string): string;
  /** One source row → a verse word, or null when the row is not a word we list. */
  export function verseWordOf(row: { gloss: string; strongs: string }, known: ReadonlySet<string>): VerseWord | null;
  /** Drop repeats of an id within a verse, keeping the first. */
  export function uniqueWords(words: VerseWord[]): VerseWord[];

  // GET /api/words/verse?book=42&chapter=3&verse=16 → 200 { words: VerseWord[] }
  //   400 { error } for a book, chapter or verse that does not exist (check with BOOKS and the verse count in verseWords.json)
  //   401 locked without a session (gate(), no admin right)
  ```

- [ ] **Step 1: Read the source layout.** `scripts/.words-src/tagnt1.txt`, `tagnt2.txt`, `tahot1.txt`–`tahot4.txt` are tab-separated. A data row starts with a reference such as `Jhn.3.16#03=NKO` or `Gen.1.1#02=L`. Read each file's header for what the columns and the letters after `=` mean before parsing. What is already established:
  - References are in English verse numbering ("Eng (Heb) Ref").
  - Greek rows: column 3 is the English gloss (`loved`, `[The] book`, `<the>`); column 4 starts with the Strong's number (`G0025=V-AAI-3S`). The letters after `=` say which editions have the word; keep a word only if the KJV's text has it (the header says which letter that is).
  - Hebrew rows: column 4 is the gloss (`in/ beginning`, `he created`); column 5 is the tagging, with the root word in braces (`H9003/{H7225G}`, `{H1254A}`). The root's number, without its letter suffix and leading zeros, is the id (`H7225`, `H1254`). Prefixes and suffixes outside the braces are not listed.
  - The existing count code in the script already reads these files; reuse its parsing where it fits.

- [ ] **Step 2: Write the failing unit tests** in `tests/wordBuild.test.ts`:

```ts
describe("verse words", () => {
  const known = new Set(["G25", "G2316", "G3588", "H1254", "H7225"]);
  it("cleans a gloss", () => {
    expect(cleanGloss("[The] book")).toBe("The book");
    expect(cleanGloss("<the>")).toBe("the");
    expect(cleanGloss("in/ beginning")).toBe("in beginning");
    expect(cleanGloss("  he  created ")).toBe("he created");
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
  it("keeps the first of a repeated word", () => {
    expect(uniqueWords([["loved", "G25"], ["God", "G2316"], ["he loved", "G25"]])).toEqual([["loved", "G25"], ["God", "G2316"]]);
  });
});
```

- [ ] **Step 3: Run it** (`npx vitest run tests/wordBuild.test.ts --reporter=dot`). Expected: FAIL, the new exports are missing.

- [ ] **Step 4: Implement** the four exports in `src/lib/wordBuild.ts` and `src/lib/verseWords.ts`. `cleanGloss`: remove `[`, `]`, `<`, `>`, turn `/` into a space, collapse whitespace, trim.

- [ ] **Step 5: Run it.** Expected: PASS.

- [ ] **Step 6: Extend `scripts/build-words.mts`** to write `src/data/verseWords.json` in the `VerseWords` shape, one compact line per book, and print: verses with words, verses of the KJV with none, and the file size. Book order is `BOOKS` in `src/lib/books.ts`; map the source's book codes to it explicitly and fail loudly on a code that maps to nothing. Run `npm run words:build`; `words.json` must come out byte-identical (`git diff --stat` shows only the new file).

- [ ] **Step 7: Write the data test** `tests/verseWordsData.test.ts`, against the real files:

```ts
import { describe, it, expect } from "vitest";
import data from "../src/data/verseWords.json";
import kjv from "../src/data/kjv.json";
import words from "../src/data/words.json";
import { BOOKS } from "../src/lib/books";
import { wordsOfVerse, type VerseWords } from "../src/lib/verseWords";

const V = data as VerseWords;
const book = (name: string) => BOOKS.findIndex((b) => b.name === name);
const ids = (name: string, c: number, v: number) => wordsOfVerse(V, book(name), c, v).map(([, id]) => id);
const known = new Set((words as { id: string }[]).map((w) => w.id));

describe("verseWords.json", () => {
  it("has the words of well-known verses, in order", () => {
    expect(ids("Genesis", 1, 1).slice(0, 3)).toEqual(["H7225", "H1254", "H430"]);
    expect(ids("John", 3, 16)).toEqual(expect.arrayContaining(["G25", "G2316", "G2889"]));
    expect(ids("Psalms", 23, 1)).toContain("H7462");
  });
  it("uses English verse numbering", () => {
    expect(ids("Psalms", 51, 1)).toContain("H2603"); // "Have mercy": 51:3 in Hebrew
  });
  it("has the verses the KJV has and the modern Greek text omits", () => {
    expect(ids("Acts", 8, 37).length).toBeGreaterThan(0);
    expect(ids("Matthew", 17, 21).length).toBeGreaterThan(0);
  });
  it("covers the KJV", () => {
    let total = 0, missing = 0;
    (kjv as string[][][]).forEach((chapters, b) => chapters.forEach((verses, c) => verses.forEach((_, v) => { total++; if (wordsOfVerse(V, b, c + 1, v + 1).length === 0) missing++; })));
    expect(missing / total).toBeLessThan(0.002);
  });
  it("lists only words the desk has, never the skipped ones, never twice in a verse", () => {
    for (const chapters of V) for (const verses of chapters) for (const list of verses) {
      const seen = new Set<string>();
      for (const [gloss, id] of list) {
        expect(known.has(id), id).toBe(true);
        expect(["G3588", "G2532", "G1161", "H853"]).not.toContain(id);
        expect(gloss.length).toBeGreaterThan(0);
        expect(seen.has(id)).toBe(false);
        seen.add(id);
      }
    }
  });
  it("answers [] for a verse that does not exist", () => {
    expect(wordsOfVerse(V, book("John"), 3, 99)).toEqual([]);
    expect(wordsOfVerse(V, 99, 1, 1)).toEqual([]);
  });
});
```

If the book names in the test do not match `BOOKS` (for example `Psalm`), use the names `BOOKS` has. If a well-known verse's ids differ because the source tags a different Strong's number for the same word, check the source row, correct the test to what the source says, and report it. Do not drop a case.

- [ ] **Step 8: Write the route test** `tests/verseWordsRoute.test.ts`, following `tests/wordsRoute.test.ts`: 401 without a session; with a session, `?book=<John>&chapter=3&verse=16` gives 200 and a list containing `["loved", "G25"]` or the source's gloss for G25; `verse=99`, `chapter=0`, `book=99` and a missing parameter each give 400.

- [ ] **Step 9: Implement the route**, following `src/app/api/chapter/route.ts` for parameter reading and `src/app/api/words/route.ts` for the gate. `Cache-Control: private, max-age=86400`.

- [ ] **Step 10: Run** the three test files, then `npm test`, `npx tsc --noEmit`, `npm run lint`. Expected: clean.

- [ ] **Step 11: Commit.**

```bash
git add scripts/build-words.mts src/lib/wordBuild.ts src/lib/verseWords.ts src/lib/wordSources.ts src/data/verseWords.json src/app/api/words/verse/route.ts README.md tests/wordBuild.test.ts tests/verseWordsData.test.ts tests/verseWordsRoute.test.ts
git commit -m "Bundle the Greek and Hebrew words of each verse"
```

---

### Task 2: The panel

**Files:**
- Create: `src/lib/versePanel.ts`, `src/app/WordsInVerse.tsx`
- Modify: `src/lib/wordInput.ts` (`wordKeyAction`), `src/app/page.tsx`
- Test: `tests/versePanel.test.ts`, `tests/wordInput.test.ts`, `tests/wordsInVerse.test.tsx`

**Interfaces:**
- Consumes: `VerseWord` (Task 1); `Word`; `useWords().byId`; `wordParts`, `wordHeader`, `wordLabel`; the page's `showWord`/`copyWord`, `fail`, `describeFailure`/`failureFrom`, `result` (`ref: { book, chapter, verseStart, verseEnd }`, `passage.verses`), `BOOKS`.
- Produces:
  ```ts
  // src/lib/versePanel.ts — pure
  export const PANEL_SIZE = 9;
  export type PanelRow = { gloss: string; word: Word };
  export function panelRows(entries: VerseWord[], byId: (id: string) => Word | null): PanelRow[];   // drops ids byId cannot find
  export function panelPage(rows: PanelRow[], page: number): { rows: PanelRow[]; page: number; pages: number }; // page wraps
  /** The verses a result covers: verseStart..verseEnd, or 1..last for a whole chapter (verseStart 0). */
  export function verseSpan(ref: { verseStart: number; verseEnd: number }, lastVerse: number): { first: number; last: number };
  export function stepVerse(verse: number, delta: -1 | 1, span: { first: number; last: number }): number; // clamps, never wraps
  export function verseLabel(bookName: string, chapter: number, verse: number): string;               // "John 3:16"

  // src/lib/wordInput.ts — wordKeyAction's context and actions grow
  ctx: { inputEmpty: boolean; showing: "card" | "list" | "panel" | null; count: number; verse: boolean }
  //   verse: a verse result is on screen, or the card showing was picked from a verse
  | { type: "panel" }                 // "." → open the panel, or the next nine when it is open
  | { type: "step"; delta: -1 | 1 }   // ArrowLeft / ArrowRight with the panel open

  // src/app/WordsInVerse.tsx
  export function WordsInVerse(props: {
    label: string;                     // "John 3:16"
    state: "loading" | "ready" | "failed";
    failure?: string;                  // the desk's failure message when state is "failed"
    rows: PanelRow[];                  // the page of rows to show
    page: number; pages: number;
    canStep: { back: boolean; forward: boolean };
    onPick: (row: PanelRow) => void;
    onMore: () => void;                // next nine
    onStep: (delta: -1 | 1) => void;
    onClose: () => void;
  }): JSX.Element;
  ```

- [ ] **Step 1: Write the failing tests.**

`tests/versePanel.test.ts`:
  - `panelRows` keeps order, attaches each word, and drops an id `byId` returns null for.
  - `panelPage` of 20 rows: page 0 has rows 1–9 and `pages` 3; page 2 has 2 rows; page 3 wraps to page 0; an empty list gives `{ rows: [], page: 0, pages: 0 }`.
  - `verseSpan({ verseStart: 16, verseEnd: 18 }, 36)` → `{ first: 16, last: 18 }`; `verseSpan({ verseStart: 0, verseEnd: 0 }, 6)` → `{ first: 1, last: 6 }`; `verseSpan({ verseStart: 5, verseEnd: 5 }, 30)` → `{ first: 5, last: 5 }`.
  - `stepVerse(16, 1, { first: 16, last: 18 })` → 17; `stepVerse(18, 1, …)` → 18; `stepVerse(16, -1, …)` → 16.
  - `verseLabel("John", 3, 16)` → `"John 3:16"`.

`tests/wordInput.test.ts`, added cases (existing cases gain `verse: false` and must still pass):
  - `.` with a verse on screen and nothing showing → `{ type: "panel" }`; with a card that came from a verse → `{ type: "panel" }`; with the panel open → `{ type: "panel" }`.
  - `.` with no verse on screen → null; with the candidate list showing → null; with a non-empty box → null (so `john 3.16` types).
  - Panel open: `1`–`9` within `count` → pick; `0` → null; `ArrowRight` → `{ type: "step", delta: 1 }`; `ArrowLeft` → `{ type: "step", delta: -1 }`; `Enter` and `-` → null.
  - `ArrowLeft`/`ArrowRight` with the panel closed → null.
  - No letter acts in any state, including `w` and `W` with a verse on screen.

`tests/wordsInVerse.test.tsx` (render as `tests/wordCandidates.test.tsx` does):
  - ready with two rows: shows the heading `Words in this verse`, the label `John 3:16`, each row's number, gloss, transliteration, script and the start of the meaning, and the line `English here is word for word, so it may differ from your translation.`
  - `pages: 3`, `page: 0` shows `Next nine` and `1 of 3`; `pages: 1` shows neither.
  - `canStep.back` false disables `Previous verse`; forward true enables `Next verse`; a single-verse result (both false) shows neither button.
  - loading shows `Loading the words in John 3:16…`; failed shows the failure text and no rows; ready with no rows shows `No words listed for John 3:16.`

- [ ] **Step 2: Run them.** Expected: FAIL.

- [ ] **Step 3: Implement** `versePanel.ts`, the `wordKeyAction` changes and `WordsInVerse.tsx`. The component follows `WordCandidates.tsx` for rows, classes and 44 px targets; rows are buttons; key hints (`.`, `←`, `→`, digits) are shown as existing hints are.

- [ ] **Step 4: Run them.** Expected: PASS.

- [ ] **Step 5: Wire the page.**
  - State: `panel: null | { book: number; chapter: number; verse: number; span: { first: number; last: number }; page: number; load: { state: "loading" } | { state: "ready"; entries: VerseWord[] } | { state: "failed"; failure: string } }`.
  - Opening (`.` or the button, with a verse result on screen): verse is `span.first`; fetch `/api/words/verse`. Opening from a card that was picked from a verse reopens on that card's verse and span. The panel sits with the verse result still on screen above or below it; opening it does not clear the result.
  - Fetch: go through the page's existing failure handling for a non-OK answer (a 401 must show the locked banner, as other 401s do); a network error uses the existing offline failure. Each fetch carries a token; an answer whose token is not current is dropped. Opening the panel copies nothing.
  - If the words (`useWords`) are not ready when the panel opens, call `words.retry()` and show the panel as loading until they are; rows are `panelRows(entries, words.byId)`.
  - `step`: move `verse` with `stepVerse`, reset `page` to 0, fetch.
  - `panel` when open: `page + 1` through `panelPage` (wraps).
  - Pick: close the panel and call the existing show-and-copy path with `reference: verseLabel(...)`, so the card, toast, log and parts are the word flow's own. The card remembers `{ book, chapter, verse, span }` so `.` can reopen. Log meta gains `reference`. Enter-again and `-` on that card keep the reference.
  - Escape closes the panel and leaves the verse on screen. A new lookup, a description search, a tab change and a word typed by ear close it.
  - `wordKeyAction` is called with `showing: "panel"` when the panel is open and `verse: true` as defined above, in the same two handlers as today.
  - The verse result's action row gains a button `Words in this verse` (key hint `.`). The `?` guide's "Looking up a word" group gains `.` ("Words in this verse, with a verse on screen"), `←` `→` ("Previous or next verse in the panel"). The palette gains `Words in this verse` when a verse is on screen.

- [ ] **Step 6: Trace by reading the code**, one line each in the report: `john 3 16` then `.`; `1`; `.` again from the card; `-` on that card (reference kept?); `john 3.16` typed with a verse on screen; `ps 23` then `.` then `→` six times; `.` twice on a verse with more than nine words; Escape; a 401 from the panel's fetch; stepping twice quickly (the first answer arriving last).

- [ ] **Step 7: Run** `npx vitest run --reporter=dot`, `npx tsc --noEmit`, `npm run lint`, `npm run build`. Expected: clean.

- [ ] **Step 8: Commit.**

```bash
git add src/lib/versePanel.ts src/lib/wordInput.ts src/app/WordsInVerse.tsx src/app/page.tsx tests/versePanel.test.ts tests/wordInput.test.ts tests/wordsInVerse.test.tsx
git commit -m "List the Greek and Hebrew words behind the verse on screen"
```

---

### Task 3: Copy, credits and the note

**Files:**
- Modify: `docs/ui-copy.md`, `PRODUCT.md`, `README.md`, `src/lib/whatsNew.ts`, `tests/whatsNew.test.tsx`

- [ ] **Step 1: `docs/ui-copy.md`.** Under Recurring labels add `Words in this verse`, `Next nine`, `Previous verse`, `Next verse`. Under Terms, note that the panel's English is "word for word", never "interlinear".
- [ ] **Step 2: `PRODUCT.md`.** In the word-lookup capability add the panel: what opens it, what a pick copies (with the reference), where its words come from (STEPBible's tagged Greek and Hebrew texts, bundled). Add `.` to the key list. Add `src/data/verseWords.json` under Evidence on Hand.
- [ ] **Step 3: `README.md`.** Describe the panel where the word lookup is described, and `.`, `←`, `→` where keys are listed.
- [ ] **Step 4: What's New.** Replace the note:

```ts
export const WHATS_NEW: WhatsNewNote = {
  id: "words-in-verse-2026-12",
  text: "New: with a verse on screen, press . to list the Greek or Hebrew words behind it, then a number to copy one.",
};
```

Update `tests/whatsNew.test.tsx` to the new note; it must still assert something real about it.
- [ ] **Step 5: Run** `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`. Expected: clean.
- [ ] **Step 6: Commit.**

```bash
git add docs/ui-copy.md PRODUCT.md README.md src/lib/whatsNew.ts tests/whatsNew.test.tsx
git commit -m "Describe Words in this verse"
```
