# English word lookup — design

**Date:** 2026-12-11
**Status:** approved in conversation, awaiting written-spec review
**Builds on:** `2026-12-10-greek-hebrew-words-design.md` (word lookup) and `2026-12-11-word-post-format.md` (e-Sword post layout)

## Goal

An operator who knows only the English word types it into the search box (`glory`) and gets the Greek and Hebrew words that English stands for in the verse data: doxa G1391, kavod H3519 and so on. They don't need to find a verse first. Copying works as it does today, in the e-Sword layout.

Today the box matches only transliterations, Strong's numbers and aliases. An English word gets look-alike spellings, which are usually noise, and the only way to the right word is a verse plus the "Words in this verse" panel.

## Decisions (from the conversation)

| Question | Decision |
|---|---|
| List shape | English matches first, most-used first. Spelling look-alikes fill the remaining slots. Keys unchanged. |
| Word forms | Exact English word only, plus folding of KJV endings (loveth → loves). No stemming: "glory" never brings in "glorify". |
| Source | A prebuilt index, generated with the other word data, loaded with the word list and searched on the device. |

## Part 1: data

### `src/data/englishWords.json`

`scripts/build-words.mts` writes this file next to `words.json` and `verseWords.json`, from the same verse data:

```json
{ "glory": [["G1391",146],["H3519",113],["H8597",5],["H3513",3]], "love": [["G26",105],["H157",78]] }
```

- **Shape:** `Record<string, [id: string, count: number][]>`, keyed by an English word in lowercase a–z.
- **Source of the English:** the English in `verseWords.json` is STEPBible's word-for-word gloss (the "word for word" in `docs/ui-copy.md`), not the KJV's wording, so the counts mean "how often this word is glossed with this English", and the row label says "English", not "KJV".
- **Counting:** for every verse word `[gloss, id]` in `verseWords.json`, lowercase the gloss and split it into runs of `[a-z]+`.
  - If the gloss has more than one word, drop the filler words below.
  - If the gloss is one word, keep it even when it is a filler word, so "the" on its own still counts.
  - Each remaining word adds 1 to `(word, id)`.
- **Filler words:** the, a, an, of, to, and, or, he, she, it, we, they, you, ye, thou, i, his, her, its, our, their, my, your, thy, thee, him, them, me, us, will, shall, be, is, are, was, were, has, have, had, hath, that, in, for, with, from, on, by, at, not.
- **Ranking:** count descending. On a tie, Strong's number in natural order, so G2 comes before G10. Keep at most 9 numbers per English word, which is `WORD_LIMIT`.
- **Every id must exist in `words.json`.** The build stops with an error naming the first missing id.
- **Size:** measured on the current data, about 12,200 English words, about 510 KB raw and about 165 KB gzipped.
- **Measured results:**
  - glory → doxa 146, kavod 113, tipharah 5, kavad 3
  - spirit → pneuma 315, ruach 197
  - love → agapē 105, ahav 78, agapaō 52, ahavah 32
  - know → yada 487, eidō 193, ginōskō 92

The counting is a pure function `countEnglish(verses: VerseWords): EnglishIndex` in `src/lib/englishWords.ts`, so it can be tested without the build script.

### Loading

`/api/words` adds a field: `{ words, aliases, english }`. It goes out in the same single download the browser already makes, with no new request and no new loading state.

`fetchWordIndex` checks the response:
- `words` and `aliases` are still required, as today.
- `english` is optional. If it is missing or not a plain object, the index is built with an empty English map. English lookup is then off and spelling search works as it does today. A cached older response therefore never breaks the box.
- Inside a valid map, an entry whose value isn't an array of `[string, number]` pairs is skipped, and so is a pair whose id isn't in the word list. The rest of the map still loads.

### KJV endings

The verse data's English (STEPBible's word-for-word gloss, not the KJV's wording) is modern ("loves", "believes"), but operators may type KJV forms. On the device, when the typed word is not itself an index key, try these in order and use the first that is a key:

1. **Irregular forms:** hath → has, doth → does, saith → says.
2. **-eth → -s:** loveth → loves, believeth → believes, giveth → gives.
3. **-est → the word without the ending:** lovest → love, knowest → know. Also try the result plus "e" (givest → give), because removing "est" from givest leaves "giv".

Nothing else is stemmed.

## Part 2: search and the list

### Order of the list

`searchWords(index, input)` for Latin-script input returns up to `WORD_LIMIT` (9) matches, in this order:

1. **A pinned alias**, if the input is a known alias, exactly as today.
2. **English matches**, in the index's order (count descending), skipping a word already listed.
3. **Spelling matches** (exact, then prefix, then close, as today), skipping words already listed, until 9 are listed.

Input in Greek or Hebrew script skips step 2.

### The `english` field

`WordMatch` gains an optional `english?: { word: string; count: number }`.
- **Which rows get it:** it is set on a match the English step found, including a word that also matched as a pinned alias or by spelling.
- **`word`:** the index key that was used, so for "loveth" it is "loves".

### No automatic copy for English

`exact` stays as today. Only a pinned alias, or a lone exact match in Greek or Hebrew script, copies straight away. An English match never copies on its own, even when it is the only one, because English nearly always maps to both a Greek and a Hebrew word.

### Rows

`WordCandidates.tsx` renders English rows the same way as other rows: transliteration and script, language, short meaning. It adds one line:

```
English “glory” · 146×
```

Rows found only by spelling are unchanged. The heading stays "Possible words". Option 0, "Search verses for “glory” instead", stays.

### Unchanged

- **Keys and panel:** 1–9 copies in the e-Sword layout, 0 searches verses, and the "Words in this verse" panel and its keys are unchanged.
- **What counts as a word lookup:** `wordQuery` is unchanged. Bible book names and translation names ("Acts", "Revelation", "Numbers", "KJV") still go to verses, and input with spaces or digits is still not a word lookup.
- **Unknown words:** an English word that isn't in the index ("smartphone") shows only spelling matches, as today.

## Part 3: errors, tests, docs

### Errors

- **At build time:** the build fails if `englishWords.json` can't be written, or if an id is missing from `words.json`, the same way it fails for the other word files.
- **When loading:** a missing or malformed `english` field means no English lookup and no error message. Spelling search still works.
- **Unknown ids:** an English entry for an id the word list doesn't have is dropped, never shown as a blank row.

### Tests

- **`tests/englishWords.test.ts`**, for `countEnglish` on a small verse set:
  - filler words are dropped from a phrase ("the glory" counts only for "glory");
  - a lone "the" is kept;
  - ranking is count descending, with ties in Strong's natural order;
  - at most 9 numbers per word.
- **`tests/wordsRoute.test.ts`**: `/api/words` returns `english`.
- **Real data, also in `tests/englishWords.test.ts`:**
  - "glory" returns G1391 then H3519.
  - "spirit" starts with G4151 and H7307.
  - Every id in `englishWords.json` exists in `words.json`.
- **`tests/wordSearch.test.ts`**:
  - English matches come before spelling matches.
  - A pinned alias stays first and is not listed twice.
  - The list stops at 9 rows.
  - An English match never sets `exact`.
  - "loveth" uses "loves", "hath" uses "has", "lovest" uses "love", "givest" uses "give".
  - Greek-script input skips English.
  - An empty English map gives today's results.
- **`tests/useWords.test.ts`**:
  - a response without `english` loads, with English off;
  - a malformed `english` loads, with English off;
  - an entry with a bad shape is skipped.
- **`tests/wordCandidates.test.tsx`**:
  - the `English “glory” · 146×` line renders on English rows;
  - rows found only by spelling are unchanged.

### Docs

- **`README.md`** and **`PRODUCT.md`**: one line each on looking up a word by its English.
- **`docs/ui-copy.md`**: the `English “…” · N×` line, which uses the same English as "word for word".
- **`src/lib/whatsNew.ts`**: one new entry, "Type an English word like “glory” to find the Greek and Hebrew behind it."

## Out of scope

- **Word families:** "glory" does not bring in "glorify" or "glorious".
- **Phrases:** English phrases such as "Holy Ghost" or "born again".
- **Book names as English:** English words that are also book or translation names; they keep going to verses.
- **Other translations:** English from any translation other than the verse data's.
- **Narrowing:** narrowing results to the Old Testament, the New Testament or a verse range.
