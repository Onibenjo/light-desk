# English Word Lookup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Typing an English word such as `glory` in the search box lists the Greek and Hebrew words glossed with it (doxa G1391, kavod H3519…), most-used first, ahead of spelling look-alikes.

**Architecture:** `scripts/build-words.mts` counts `(English word, Strong's id)` pairs from `verseWords.json` into a new bundled `src/data/englishWords.json`. `/api/words` adds that file as an `english` field. The browser builds it into the existing `WordIndex`, and `searchWords` puts English matches before spelling matches. The candidate list shows one extra line on English rows.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Vitest 4. Node runs `scripts/*.mts` directly.

**Spec:** `docs/superpowers/specs/2026-12-11-english-word-lookup-design.md`

## Global Constraints

- The English map is `Record<string, [id: string, count: number][]>`. Keys are lowercase `[a-z]+`. Each key has at most 9 pairs (`WORD_LIMIT`), sorted by count descending, then by Strong's number in natural order (G2 before G10).
- **Filler words**, dropped only from a gloss of more than one word: the, a, an, of, to, and, or, he, she, it, we, they, you, ye, thou, i, his, her, its, our, their, my, your, thy, thee, him, them, me, us, will, shall, be, is, are, was, were, has, have, had, hath, that, in, for, with, from, on, by, at, not.
- **KJV ending folds.** These apply only when the typed word is not a key. Try each in order and use the first form that is a key:
  1. hath → has, doth → does, saith → says.
  2. -eth → -s.
  3. -est → the word without the ending, then that form plus "e".
- **List order:** a pinned alias first, then English matches in index order, then spelling matches. No word is listed twice, and the list holds at most 9 rows.
- **No automatic copy:** an English match never sets `exact`.
- **No English step for script:** input in Greek or Hebrew script skips the English step.
- **Row line, exact copy:** `English “glory” · 146×`. Use curly quotes and a middle dot. `146` is the count, followed by `×`.
- **Bad `english` data:** a missing or malformed `english` field never fails the load. English lookup is simply off. A bad entry or an unknown id is skipped.
- **What's new:** `WHATS_NEW` is a single entry. Replace it with id `english-word-lookup-2026-12` and the text `New: Type an English word like “glory” to find the Greek and Hebrew behind it.`
- **Commits:** no `Co-Authored-By` or "Generated with Claude Code" lines.

## Review Focus

1. **Capitals:** an operator types `Glory` or `GLORY`. Expect the same results as `glory`. Task 2 test.
2. **Punctuation around the word:** an operator types `glory,` or pastes `“glory”`. `wordQuery` already trims punctuation before it reaches the search; `searchWords` must lowercase and use letters only. Task 2 test.
3. **Folding must not hide real words:** a typed word that is itself a key never gets folded. For example, `best` stays `best` and is not folded to `b`. Task 2 test.
4. **Too-short folds:** a fold must not produce a stem shorter than 2 letters, so `est` alone yields no fold. Task 2 test.
5. **Older word list:** an old cached `/api/words` body has no `english` field. It must still load and search. Task 2 test.

---

### Task 1: The English index, its build and its route

**Files:**
- Create: `src/lib/englishWords.ts`
- Create: `tests/englishWords.test.ts`
- Modify: `scripts/build-words.mts`, after the `verseWords.json` write near line 433
- Create (generated): `src/data/englishWords.json`
- Modify: `src/app/api/words/route.ts`, at the `JSON.stringify({ words, aliases })` line
- Modify: `tests/wordsRoute.test.ts`

**Interfaces:**
- Consumes: `VerseWords` from `src/lib/verseWords.ts`.
- Produces, in `src/lib/englishWords.ts`:
  - `export type EnglishIndex = Record<string, [string, number][]>`
  - `export const FILLER: ReadonlySet<string>`
  - `export function countEnglish(verses: VerseWords, limit?: number): EnglishIndex`. The default limit is 9.
  - `export function kjvForms(word: string): string[]` returns the fold candidates in order; it does not check them against the index.
  - `export function parseEnglish(raw: unknown): EnglishIndex` returns `{}` for a non-object. Inside an object it keeps only the keys whose value is an array of `[string, finite number]` pairs, and drops the bad pairs.

- [ ] **Step 1: Write the failing tests** in `tests/englishWords.test.ts`.

```ts
const verses: VerseWords = [[[ [["the glory","G1391"],["glory","G1391"],["glory","H3519"]], [["the","G3739"],["He dwelt","G4637"]] ]]];
expect(countEnglish(verses).glory).toEqual([["G1391",2],["H3519",1]]);
expect(countEnglish(verses).the).toEqual([["G3739",1]]);      // lone filler kept
expect(countEnglish(verses).he).toBeUndefined();              // filler dropped from "He dwelt"
expect(countEnglish(verses).dwelt).toEqual([["G4637",1]]);
// ties: natural Strong's order
expect(countEnglish([[[ [["x","G10"],["x","G2"]] ]]]).x).toEqual([["G2",1],["G10",1]]);
// limit
const many: VerseWords = [[[ Array.from({ length: 12 }, (_, i) => ["x", `G${i + 1}`] as [string, string]) ]]];
expect(countEnglish(many).x).toHaveLength(9);
expect(kjvForms("hath")).toEqual(["has"]);
expect(kjvForms("loveth")).toEqual(["loves"]);
expect(kjvForms("lovest")).toEqual(["lov", "love"]);
expect(kjvForms("givest")).toEqual(["giv", "give"]);
expect(kjvForms("est")).toEqual([]);
expect(kjvForms("glory")).toEqual([]);
expect(parseEnglish(null)).toEqual({});
expect(parseEnglish({ glory: [["G1391", 146], ["bad"], [1, 2]], love: "x" })).toEqual({ glory: [["G1391", 146]] });
```

Add a `describe("the bundled English index")` that imports `src/data/englishWords.json` and `src/data/words.json` and checks:
- `glory`, with its first two ids being `["G1391", "H3519"]`;
- `spirit`, with its first two ids being `["G4151", "H7307"]`;
- that every id in the file exists in `words.json`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/englishWords.test.ts --reporter=dot`
Expected: FAIL, because the module cannot be found.

- [ ] **Step 3: Implement `src/lib/englishWords.ts`.** It must be pure, browser-safe and have no imports beyond types.
  - **`countEnglish`:** splits each gloss with `/[a-z]+/g` on its lowercased form and applies the filler rule from the Global Constraints. Compare ids in natural order with `localeCompare(b, undefined, { numeric: true })`.
  - **`kjvForms`:** a stem shorter than 2 letters gives no candidate.

- [ ] **Step 4: Make the build write the file.** In `scripts/build-words.mts`, after `verseWords.json` is written:
  1. Run `const english = countEnglish(verses.data)`.
  2. Throw an error if any id in it is not in `words`. Name the first such id.
  3. Write `src/data/englishWords.json` with one key per line (`"{\n" + entries.map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}\n"`), with keys sorted.
  4. Log the word count and the raw and gzipped byte sizes, like the `verseWords.json` line.

  Then run `npm run words:build`. Afterwards `git status` must show `src/data/englishWords.json` as new. `words.json` and `verseWords.json` must be unchanged; if either changed, stop and report it.

- [ ] **Step 5: Serve it.**
  - **Route:** in `src/app/api/words/route.ts`, import `@/data/englishWords.json` as `english` and send `JSON.stringify({ words, aliases, english })`.
  - **Test:** add a case to `tests/wordsRoute.test.ts` that follows the existing session-faking case. The body's `english.glory[0][0]` must be `"G1391"`.

- [ ] **Step 6: Run the tests**

Run: `npx vitest run tests/englishWords.test.ts tests/wordsRoute.test.ts tests/wordsData.test.ts tests/verseWordsData.test.ts --reporter=dot`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/englishWords.ts tests/englishWords.test.ts scripts/build-words.mts src/data/englishWords.json src/app/api/words/route.ts tests/wordsRoute.test.ts
git commit -m "Count the English behind each Greek and Hebrew word and serve it with the word list"
```

### Task 2: Search by English

**Files:**
- Modify: `src/lib/wordSearch.ts`
- Modify: `src/app/useWords.ts` (`fetchWordIndex`)
- Modify: `tests/wordSearch.test.ts`
- Modify: `tests/useWords.test.ts`

**Interfaces:**
- Consumes: `EnglishIndex`, `kjvForms` and `parseEnglish` from Task 1.
- Produces:
  - `WordRank` gains `"english"`.
  - `WordMatch = { word: Word; rank: WordRank; english?: { word: string; count: number } }`.
  - `buildWordIndex(words: Word[], aliases: Record<string, string>, english?: EnglishIndex): WordIndex`. Ids missing from `words` are dropped at build time.
  - `WordIndex` gains `english: Map<string, { word: Word; count: number }[]>`.
  - `searchWords` keeps its signature.

- [ ] **Step 1: Write the failing tests** in `tests/wordSearch.test.ts`. Build a second index: `buildWordIndex(WORDS, { dunamis: "G1411" }, { glory: [["G1391", 146], ["H3519", 113]], loves: [["H157", 33]], love: [["G26", 105]], has: [["G2192", 49]], give: [["G1325", 9]], best: [["G4413", 2]] })`. Extend `WORDS` with any of these ids that it lacks.
  - `"glory"`:
    - the first two matches are G1391 then H3519, each with `rank: "english"`;
    - the first carries `english: { word: "glory", count: 146 }`;
    - `exact` is `null`.
  - **Capitals and punctuation:** `"Glory"`, `"GLORY"` and `"glory,"` give the same first id as `"glory"`.
  - **Folds:**
    - `"loveth"` gives H157, with `english.word` `"loves"`;
    - `"hath"` gives G2192;
    - `"lovest"` gives G26;
    - `"givest"` gives G1325;
    - `"best"` gives G4413, with `english.word` `"best"`.
  - **Pinned alias:**
    - `"dunamis"` with a `dunamis` English entry pointing at G1411 still has the alias first;
    - G1411 appears once;
    - that row carries `english`.
  - **Order and limit:**
    - spelling matches come after English matches;
    - with 9 English ids, no spelling match is listed and the length is 9.
  - **Skips:**
    - Greek-script input (`"δόξα"`) never has `rank: "english"`;
    - an index built without the third argument gives today's results for every existing case;
    - an English entry whose id is not in `WORDS` is dropped.

  In `tests/useWords.test.ts`:
  - a body with `english: { agape: [["G26", 1]] }` makes `searchWords(…, "agape").matches[0].rank` equal `"english"`;
  - a body with `english: "broken"` still loads and searches by spelling;
  - the existing body with no `english` still passes.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/wordSearch.test.ts tests/useWords.test.ts --reporter=dot`
Expected: FAIL.

- [ ] **Step 3: Implement.**
  - **`searchWords`, English key:** for Latin input, the key is the input lowercased with every letter outside `a-z` removed, and no sound-folding. If that key is not in `index.english`, try `kjvForms(key)` in order.
  - **`searchWords`, list order:** a pinned alias first, then English matches, then spelling matches, as in the Global Constraints. When the pinned word is also an English match, it carries `english`.
  - **`exact`:** the existing logic stays.
  - **`fetchWordIndex`:** passes `parseEnglish((body as { english?: unknown }).english)` as the third argument.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/wordSearch.test.ts tests/useWords.test.ts tests/wordInput.test.ts --reporter=dot`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/wordSearch.ts src/app/useWords.ts tests/wordSearch.test.ts tests/useWords.test.ts
git commit -m "List the words behind an English word first in the word search"
```

### Task 3: The row line and the docs

**Files:**
- Modify: `src/app/WordCandidates.tsx`
- Modify: `tests/wordCandidates.test.tsx`
- Modify: `src/lib/whatsNew.ts`
- Modify: `tests/whatsNew.test.tsx`
- Modify: `README.md` (line 12), `PRODUCT.md` (line 49), `docs/ui-copy.md` (the table near line 89)

**Interfaces:**
- Consumes: `WordMatch.english` from Task 2.

- [ ] **Step 1: Write the failing tests.**
  - **English row:** in `tests/wordCandidates.test.tsx`, a match with `english: { word: "glory", count: 146 }` renders the text `English “glory” · 146×`.
  - **Spelling-only rows:** the existing two-row render contains no `English “`.
  - **What's new:** `tests/whatsNew.test.tsx` expects id `english-word-lookup-2026-12` and text containing `“glory”`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/wordCandidates.test.tsx tests/whatsNew.test.tsx --reporter=dot`
Expected: FAIL.

- [ ] **Step 3: Implement.**
  - **The line:** in `WordCandidates.tsx`, render it as one more `<span>` after the language line, styled like the meaning line (`mt-1 block font-text text-sm text-ink-400`), only when `english` is set.
  - **`WHATS_NEW`:** replace it with the values from the Global Constraints. Leave out `href` and `linkLabel`.
  - **`README.md:12` and `PRODUCT.md:49`:** add one sentence to each. "Type an English word (`glory`) and the words it stands for in the word-for-word English are listed first, most-used first (doxa, kavod), each marked `English “glory” · 146×`. KJV endings such as `loveth` and `hath` are understood; nothing copies until a word is picked."
  - **`docs/ui-copy.md`:** add one row to the table near line 89. It reads: "English rows in the candidate list | English “…” · N× (the word-for-word English, and how often it stands for that word)".

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/wordCandidates.test.tsx tests/whatsNew.test.tsx --reporter=dot`
Expected: PASS.

- [ ] **Step 5: Full check**

Run: `npx vitest run --reporter=dot`, then `npx tsc --noEmit`, then `npm run lint`.
Expected: all tests pass, `tsc` is clean, and lint has 0 errors.

- [ ] **Step 6: Commit**

```bash
git add src/app/WordCandidates.tsx tests/wordCandidates.test.tsx src/lib/whatsNew.ts tests/whatsNew.test.tsx README.md PRODUCT.md docs/ui-copy.md
git commit -m "Mark English matches in the word list and announce English lookup"
```
