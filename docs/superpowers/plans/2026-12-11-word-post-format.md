# Word Post in the e-Sword Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A copied Greek or Hebrew word reads the way the church's team reads it in e-Sword: the word, its number, how it is written and said, then Strong's whole entry.

**Architecture:** The build adds two fields to each word in `src/data/words.json`: `pron` (Strong's pronunciation) and `entry` (derivation, definition and KJV usage as one line). `src/lib/wordFormat.ts` builds the new post from them. The short `meaning` stays for the rows of the candidate list and the Words in this verse panel.

**Tech Stack:** Next.js 16, React 19, TypeScript, Vitest 4. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-10-greek-hebrew-words-design.md` (sections "The post", "The word on screen", "Words in this verse", "Data"), which this plan updates. Decided with the user on 2026-12-11 from a photo of the e-Sword Strong's entry for G1391.

## The format (binding)

Typed by ear, by number, or pasted:

```
δόξα G1391
doxa
dox'-ah
From the base of G1380; glory (as very apparent), in a wide application (literal or figurative, objective or subjective): - dignity, glory(-ious), honour, praise, worship.
```

Picked from Words in this verse, line 1 carries the reference:

```
δόξα G1391 · John 1:14
```

- Line 1: the word in its own script, one space, the Strong's id; then ` · <reference>` (space, U+00B7, space) when there is one.
- Line 2: the transliteration as posted today (`translit`).
- Line 3: Strong's pronunciation (`pron`). Left out, with no blank line, when the source has none.
- Line 4: the entry.
- There is no count line and no language line. (The user chose to leave the count out: Lightdesk's count from the KJV's Greek text is 167 for G1391 where e-Sword shows 168.)
- **Word only** (`-`): lines 1 to 3.
- A post longer than `MAX_MESSAGE_CHARS` splits into parts as today; each part repeats lines 1 to 3, and the entry is split at spaces so that joining the parts' entry text with a space gives the entry back exactly.

The entry is Strong's own text from the sources already pinned in `scripts/build-words.mts`. It will not match e-Sword's wording letter for letter (e-Sword's module reads "literally or figuratively" and "glory (-ious)"); the structure is the same.

## Global Constraints

- No AI-written text in the data. Strong's words are not reworded, reordered or added to. The only edits allowed are the ones this plan names.
- Nothing about matching, aliases, the copy rule, the keys or the panel changes.
- `verseWords.json` and `kjv.json` must come out byte-identical.
- Interface copy follows `docs/ui-copy.md`. Never "concordance" or "lexicon".
- Never add `Co-Authored-By` or "Generated with" lines to commits. Do not download anything. Do not start a dev server; do not read or copy any `.env` file.
- If `npm test` shows timeouts in unrelated database tests, check `uptime`: the suite is sensitive to machine load. Rerun once when the load has dropped and report both runs.

## Review Focus

1. **Markup or source notation leaking into the entry** (`<`, `>`, `:--`, braces, doubled spaces, a cross-reference without its letter).
2. **An entry whose parts are missing**: no derivation, no definition, or no usage. Each must still read as a sentence, with no stray `: -` or leading punctuation.
3. **Hebrew on line 1.** The script is right-to-left; line 1 must be exactly `script + " " + id`, with nothing that depends on display order.
4. **A long entry split into parts**: every part within the limit, each with lines 1 to 3, and nothing lost.
5. **Everything that showed the old three-line post**: the card preview, the log, the tests, the documents.

---

### Task 1: The entry, the pronunciation and the new post

**Files:**
- Modify: `src/lib/wordTypes.ts`, `src/lib/wordBuild.ts`, `scripts/build-words.mts`, `src/data/words.json`, `src/lib/wordFormat.ts`, `src/app/WordCard.tsx`, `src/app/PostPreview.tsx` (only if the three-line header needs it), `src/app/page.tsx` (only if a call site needs it), `docs/superpowers/specs/2026-12-10-greek-hebrew-words-design.md`, `docs/ui-copy.md`, `PRODUCT.md`, `README.md`
- Test: `tests/wordBuild.test.ts`, `tests/wordsData.test.ts`, `tests/wordFormat.test.ts`, `tests/wordCard.test.tsx`, and any test that pinned the old post

**Interfaces:**
- `Word` gains `pron: string` (may be `""`) and `entry: string` (never empty). Every other field keeps its meaning.
- `RawEntry` (the build's input row) gains `pron: string` and carries the three source parts separately: `derivation: string`, `meaning: string` (the definition as the source has it, before today's `cleanMeaning`), `kjv: string`.
- New pure function in `src/lib/wordBuild.ts`:
  ```ts
  /** Strong's entry as one line: derivation, definition, then ": - " and the KJV usage. */
  export function composeEntry(parts: { derivation: string; definition: string; usage: string }): string;
  ```
- `src/lib/wordFormat.ts` keeps its exports and signatures (`wordHeader`, `wordLabel`, `wordOnly`, `wordParts`, `cardCopy`); only what they return changes. `wordHeader(word, reference?)` returns lines 1 to 3.

- [ ] **Step 1: Read the sources.** In `scripts/.words-src/`: `strongsgreek.xml` (an entry has `<greek unicode translit>`, `<pronunciation strongs="…"/>`, `<strongs_derivation>`, `<strongs_def>`, `<kjv_def>`; cross-references are `<strongsref language="GREEK|HEBREW" strongs="1380"/>`; Greek words inside the text are `<greek unicode="…" translit="…"/>`, Latin ones `<latin>`) and `HebrewStrong.xml` (`<w pron="…" xlit="…">`, `<source>`, `<meaning>` with `<def>` inside, `<usage>`; cross-references are `<w src="H7306">7306</w>`). Read how `scripts/build-words.mts` flattens these today, and what `cleanMeaning` removes, before changing anything. Look at G32, G26, G1391, G2022, G1537, G2983, H7307, H2617, H269, H3969, H430 in the raw XML.

- [ ] **Step 2: Write the failing unit tests** for `composeEntry` in `tests/wordBuild.test.ts`:

```ts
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
  });
});
```

The rules those tests pin: each part is whitespace-collapsed and trimmed; a leading `:--` or `:-` on the usage is dropped; derivation and definition are joined with a space, with `;` supplied when the derivation does not already end in `;`, `.`, `:` or `,`; when there is no definition, a derivation's trailing `;` is dropped before the usage; the usage is joined with `: - `, replacing a `:` the text before it already ends with; with only a usage, the usage stands alone; the first letter of the result is capitalised when it is a lower-case Latin letter and nothing else is changed.

- [ ] **Step 3: Run it.** `npx vitest run tests/wordBuild.test.ts --reporter=dot`. Expected: FAIL, `composeEntry` missing.

- [ ] **Step 4: Implement** `composeEntry`, and in the build flatten each source part to text: a cross-reference becomes its letter and number without leading zeros (`G1380`, `H7306`); a Greek word inside the text becomes its `unicode` form; `<latin>`, `<def>` and other inline elements become their text; editing-note elements are dropped as today. Set `pron` from the source (`""` when absent) and `entry` from `composeEntry`. `meaning` keeps exactly today's value for every word (the list and the panel use it): confirm by comparing every word's `id`, `lang`, `script`, `translit`, `strongs`, `meaning`, `kjv` and `count` before and after the rebuild; none may change.

- [ ] **Step 5: Run it.** Expected: PASS. Run `npm run words:build`; confirm `verseWords.json` is byte-identical.

- [ ] **Step 6: Data test**, added to `tests/wordsData.test.ts`:
  - `G1391`: `pron` is `dox'-ah`; `entry` is exactly `From the base of G1380; glory (as very apparent), in a wide application (literal or figurative, objective or subjective): - dignity, glory(-ious), honour, praise, worship.`
  - `G26`: `pron` is `ag-ah'-pay`; `entry` starts `From G25; love, i.e. affection or benevolence` and ends with its usage after `: - `.
  - `H7307`: `pron` is `roo'-akh`; `entry` starts `From H7306; wind; by resemblance breath` and ends `: - air, anger, blast, breath, × cool, courage, mind, × quarter, × side, spirit(-ual), tempest, × vain, (whirl-) wind(-y).` (use the source's exact characters).
  - `G32` reads as one sentence with its brackets balanced; assert its exact text after reading the source.
  - Every word: `entry` is non-empty, has no `<`, `>`, `{`, `}`, `:--`, tab or newline, no doubled space, does not start with punctuation or a space, and does not end with a space; every cross-reference in it matches `/\b[GH][1-9]\d{0,3}\b/` (no bare numbers left where the source had a reference: check by counting references in the source against the output for 200 sampled entries in the build, and report it).
  - Report, and assert as pinned numbers: how many words have an empty `pron`, how many entries lack a derivation, a definition, a usage; the longest entry's length; how many posts exceed `MAX_MESSAGE_CHARS` (default 1000).
  If one of the expected strings above is wrong because the source reads differently, correct the test to the source and report the difference; do not drop a case.

- [ ] **Step 7: The post.** Rewrite the tests in `tests/wordFormat.test.ts` first, then `src/lib/wordFormat.ts`:
  - `wordHeader(doxa)` is `δόξα G1391\ndoxa\ndox'-ah`; with a reference line 1 is `δόξα G1391 · John 1:14`; with `pron: ""` it is two lines.
  - `wordParts(doxa)` is one part: the header, a newline, the entry.
  - `wordOnly(doxa, ref)` equals `wordHeader(doxa, ref)`.
  - `wordLabel` is unchanged (`doxa · G1391`).
  - A Hebrew word: line 1 is exactly `word.script + " " + word.id`.
  - Splitting: with `max: 200` every part is within 200, each begins with the header and a newline, and the entry text of the parts joined with a space equals `word.entry`; an entry with no spaces still splits within the limit.
  - `cardCopy` returns the same shapes as today with the new text; the meta is unchanged.

- [ ] **Step 8: The card.** `WordCard` shows the post through `PostPreview`; make the three header lines read well there (line 1 large, lines 2 and 3 small), changing `PostPreview` only as far as that needs and without changing how a verse is shown (its existing tests must pass untouched). Remove the "KJV translates it: …" line: the usage is now in the post. Update `tests/wordCard.test.tsx`: the markup contains each of the four lines' text; "KJV translates it" is gone; the buttons are unchanged. The candidate list and the Words in this verse panel are not changed.

- [ ] **Step 9: Everything else that knew the old post.** Search the repository for `Strong's G`, `KJV translates`, `(ἀγάπη)`, `Greek ·`, `Hebrew ·`, `Aramaic ·` and `wordHeader`: update tests, the `?` guide or palette text if they describe the post, the log page if it parses the body, `docs/ui-copy.md`, `PRODUCT.md`, `README.md`, and the design's "The post", "The word on screen" and "Words in this verse" sections (show the new format, say there is no count line and why, say Word only is lines 1 to 3, and that the reference sits on line 1). Leave the plans of 2026-12-10 as they are: they record what was built then.

- [ ] **Step 10: Run** the word tests, then `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build`. Expected: clean.

- [ ] **Step 11: Commit** in two commits:

```bash
git add scripts/build-words.mts src/lib/wordBuild.ts src/lib/wordTypes.ts src/data/words.json tests/wordBuild.test.ts tests/wordsData.test.ts
git commit -m "Carry each word's pronunciation and whole Strong's entry"
git add -A
git commit -m "Copy a word in the e-Sword layout"
```

Before the second commit, check `git status` and stage only files this task changed.
