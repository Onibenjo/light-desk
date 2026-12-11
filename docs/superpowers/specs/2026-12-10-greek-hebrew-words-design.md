# Greek and Hebrew words — design

## Why

The Pastor names Greek and Hebrew words while preaching ("the word there is
*agape*"), and the church wants the online congregation to see them: "once
Pastor mentions any Greek or Hebrew words, let's search for it." The team
planned to install e-Sword on the Engagement PC and copy from it by hand. That
is the same alt-tab-and-reformat loop the desk was built to remove for verses.

This adds a word lookup to the desk's one box. The operator types the word as
heard, and the chat post (the word in its own script and its number, how it is
written and said, and Strong's whole entry) is on the clipboard.

## Scope

In:

- Looking up one Greek or Hebrew word and copying it as a Mixlr post.
- Picking a word from the verse on screen (second pull request).

Out:

- Verses in Greek or Hebrew.
- Replacing e-Sword. It stays on the Engagement PC for study.
- Words prepared ahead in a service order. Lookups are live only.
- Searching by English meaning ("Greek for love").
- Any AI involvement: not for meanings, not for guessing spellings.
- Editing a meaning before it is copied.

## What you see

### Typing a word

The box placeholder becomes `rom 8 28  ·  agape  ·  or describe it`.

Input is read in this order:

1. A reference, a book name or a translation code (`rom 8 28`, `john`, `amp`):
   as today.
2. A Strong's number (`G26`, `g26`, `H7307`): that word, copied at once.
3. A single word, typed by ear or pasted in its own script: checked against
   the words. See "Matching".
4. Anything else: the description search, as today.

Only a word on the alias list, a Strong's number, or a word pasted in its own
script copies at once; anything else typed shows the list. A spelling that
matches one word exactly may still be an everyday English word (`hi`, `time`,
`peter`), and the desk cannot tell, so a typed spelling copies only through an
alias. For a single word there are three outcomes:

- **An alias, or a lone exact match on pasted script** (`agape`, `ἀγάπη`): the
  word is shown and copied at once, like a verse.
- **Any other match** (`katallage`, `ruak`, `shekinah`): a list of up to
  nine candidates, an exact spelling first. Each row shows the transliteration, the script, the language
  and the start of the meaning. 1 to 9 picks one and copies it. Nothing is
  copied until a row is picked. The last row, after the candidates, is
  **Search verses for "ruak" instead** (0), which sends the word to the
  description search.
- **No match** (`covenant`): straight to the description search, as today.

### The word on screen

The card shows the post exactly as it will read in Mixlr, using the existing
part preview: line 1 large, the transliteration and the pronunciation small
beneath it, then Strong's entry. (Until 2026-12-11 the card also showed a
"KJV translates it" line that was never copied; the usage is now in the entry,
so it is gone.)

Two copy actions:

- **Copy** (Enter on lookup; Enter again on the empty box copies it again, or
  the next part): the whole post.
- **Copy word only** (`-` on the empty box): lines 1 to 3, without the entry.
  For when the Pastor gives their own meaning and the operator wants the
  spelling in the chat without contradicting the Pastor.

On a phone both are buttons. Neither is a letter key: the desk returns focus
to the box after every copy, so a letter would swallow the start of the next
word.

### The post

Laid out the way the church's team reads a word in e-Sword (decided
2026-12-11 from the e-Sword entry for G1391):

```
δόξα G1391
doxa
dox'-ah
From the base of G1380; glory (as very apparent), in a wide application (literal or figurative, objective or subjective): - dignity, glory(-ious), honour, praise, worship.
```

- Line 1: the word in its own script, a space, the Strong's id. Nothing else
  depends on display order, so a Hebrew word reads the same as a Greek one.
- Line 2: the transliteration (`translit`).
- Line 3: Strong's pronunciation (`pron`); left out, with no blank line, when
  the source has none.
- Line 4: Strong's whole entry (`entry`): everything Strong's printed for the
  word after its headword, in the source's order: an alternate form, the
  derivation, the definition, `: - ` and the KJV usage (each `:--` in the
  source is such a seam), then what follows the usage ("Compare G5368.", a
  note, a usage that runs on), joined with single spaces. The build proves
  it: the letters and digits of every entry equal those of its source. Cross-references
  are written with their letter (`G1380`, `H7306`); Greek words inside the text
  stay in Greek; the source's own `×` and `+` markers stay. The only edits are
  joining the parts, dropping editing notes, a stray brace or leading
  punctuation, and capitalising the first letter.
- There is no count line and no language line. The count is left out because
  Lightdesk's count from the KJV's Greek text (167 for G1391) differs from
  e-Sword's (168).
- **Copy word only** is lines 1 to 3.

A post longer than `MAX_MESSAGE_CHARS` is split into parts, each repeating
lines 1 to 3; the entry is split at spaces.

The short `meaning` stays in the data for the candidate list and Words in this
verse; it is no longer posted.

### Words in this verse (second pull request)

With a verse on screen, `.` on the empty box opens **Words in this verse**: the
Greek or Hebrew words behind that verse, in the order of the original text,
each with a word-for-word English gloss (`loved`, `he created`). 1 to 9 copies
one; `.` again shows the next nine. The gloss is not the wording of the
translation on screen, and the panel says so in one short line: "English here
is word for word, so it may differ from your translation." The article, *kai*
("and"), *de* ("but", "and") and the Hebrew object marker are left out (other
words for "but", such as *alla*, are listed), and a word repeated in a verse is
listed once. Opening the panel copies nothing. While the panel is open the
result card's Next verse, and its palette entry, are off: the panel's own Next
verse steps it.

A word picked this way carries the reference on line 1:

```
ἀγάπη G26 · John 3:16
```

For a passage of several verses, or a whole chapter, the panel lists the first
verse and steps through the others with `←` and `→`.

After a pick the word card replaces the panel. `.` on the empty box, with that
card showing, reopens the panel on the same verse.

### Log

Each copied word is logged with kind `word`, label `agapē · G26`, the post as
the body, and `{ strongs, wordOnly, reference? }` as meta. It shows in `/log`
with the other kinds and can be copied again from there. It does not appear in
the recent verses row, which stays verses only.

### Access

Any unlocked device, every branch. No setting.

## Matching

Lives in `src/lib/wordSearch.ts`, pure and tested, in the manner of
`songSearch.ts`.

Each word has search keys: its posted transliteration, Strong's own
transliteration, and any aliases. The typed word and every key are normalised
the same way:

- lower-case; accents, macrons and apostrophes removed (`agápē` → `agape`);
- sound-alikes folded: `oo` → `u`, `kh` and `ch` → `h`, `ph` → `f`, `c` → `k`,
  `tz` → `ts`, `w` → `v`, doubled letters → single.

Ranking:

1. **Exact**: normalised input equals a key.
2. **Starts with**: a key starts with the input (input of three letters or
   more).
3. **Close**: edit distance 1 for inputs up to five letters, 2 for longer.

Within a rank, the word that occurs more often in the Bible comes first.

A typed spelling copies a word only when it is an alias; an exact spelling
that is not an alias is row 1 of the list. A word pasted in its own script
copies when exactly one word has that script.

**Aliases** are a hand-kept file, `src/data/wordAliases.json`, mapping the
spellings preachers use to a Strong's number: about a hundred words preachers
commonly name (`agape`, `kairos`, `koinonia`, `logos`, `rhema`, `ruach`,
`shalom`, `chesed`/`hesed`, `kavod`/`kabod`, ...), their common variant
spellings, and loanwords (`abba`, `hosanna`, `selah`, `maranatha`,
`hallelujah`, `alleluia`). Each points at the entry whose meaning is the sense
preachers mean. `amen` is not aliased: Greek and Hebrew both have it, so the
list shows. An alias copies even when its spelling is also an English name or a
KJV proper name (`charis` and Harris, `hesed` and the KJV's Hesed), which is
why every alias is chosen by hand. A test checks that each spelling finds its word by the matcher's
own rules, with a short list of named exceptions (`yahweh`, `tetelestai`...).
The file grows when the log shows a miss.

## Data

### Sources

| What | Source | Licence |
| --- | --- | --- |
| Meaning, KJV usage, Greek transliteration, script | Strong's dictionary, 1890 | Text is public domain |
| Hebrew and Aramaic transliteration | STEPBible TBESH (Tyndale House) | CC BY 4.0 |
| How often each word occurs; the words of each verse and their glosses (second PR) | STEPBible TAGNT and TAHOT (Tyndale House) | CC BY 4.0 |

Before any data file is committed, the licence file in each source repository
is read, not a summary of it. Rules:

- If the ready-made Strong's JSON is GPL, build ours from the CC0 XML
  (`morphgnt/strongs-dictionary-xml` for Greek and its Hebrew counterpart).
- If TBESH does not carry a usable transliteration, or its licence is not CC BY
  as expected, Hebrew posts use Strong's own transliteration.
- The words of each verse come from the same STEPBible texts as the counts,
  which are in English verse numbering. A tagged KJV was considered and dropped:
  its tagging licence could not be confirmed.

Credits go on the verse sources page (`/diag`), in a "Words" block naming each
source and licence. Never in the chat post.

### Transliteration

- **Greek**: Strong's transliteration with accent marks removed and long-vowel
  marks kept: `agápē` → `agapē`, `lógos` → `logos`, `zōḗ` → `zōē`.
- **Hebrew and Aramaic**: STEPBible's modern spelling (`ruach`), falling back
  to Strong's (`rûwach`) for any entry STEPBible lacks.

### Shape

A build script, `scripts/build-words.mts` (rules in `src/lib/wordBuild.ts`), reads the downloaded sources and
writes `src/data/words.json`, one entry per Strong's number:

```ts
type Word = {
  id: string;        // "G26", "H7307"
  lang: "Greek" | "Hebrew" | "Aramaic";
  script: string;    // "ἀγάπη"
  translit: string;  // posted: "agapē"
  strongs: string;   // Strong's own transliteration, a search key only
  meaning: string;   // Strong's definition, verbatim; the list and Words in this verse show it
  kjv: string;       // "love, charity"
  pron: string;      // Strong's pronunciation, "ag-ah'-pay"; "" when the source has none
  entry: string;     // everything Strong's printed for the word, as one line (derivation, definition, ": - ", usage, notes)
  count: number;     // occurrences in the Bible, for ranking
};
```

The script is committed and the output is committed; the downloaded sources
are not. Aramaic is told apart by the language marker in Strong's Hebrew
entries.

For the second pull request the same script writes `src/data/verseWords.json`:
for each verse, the ordered list of `[English gloss, Strong's id]`, indexed
`[book][chapter - 1][verse - 1]`, in the KJV's standard verse numbering as the
source gives it. That is not `kjv.json`'s numbering in ten chapters (a known
defect in `kjv.json`, tracked separately), so the panel never assumes the two
agree. The KJV's notes after Paul's letters and Hebrews are left out.

### Loading

The words are searched in the browser, like the songbook. The desk fetches
them once from a cached route (`GET /api/words`) after it opens, and holds the
index in memory; matching never waits on the network. Until the words have
loaded, a single word behaves as it does today and goes to the description
search. If the fetch fails, the desk retries on the next lookup and says
nothing unless a Strong's number was typed, in which case it shows why: the words
are still loading (and the load starts now if it had not), the device is
locked (the locked banner), or the normal offline failure. The route sends
the words and the aliases.

`verseWords.json` is large, so the second pull request serves it per verse
(`GET /api/words/verse?book=&chapter=&verse=`) from the server rather than
sending it all to the browser.

## Units

| Unit | Does | Depends on |
| --- | --- | --- |
| `scripts/build-words.mts`, `src/lib/wordBuild.ts` | Sources → `words.json` (and `verseWords.json`) | downloaded sources |
| `src/lib/wordSearch.ts` | `normalizeWord`, `buildWordIndex`, `searchWords(index, input)` → ranked matches and the word to copy (an alias, or a lone pasted-script match) | nothing |
| `src/lib/wordFormat.ts` | `formatWord(word, { reference?, wordOnly? })` and splitting into parts | `MAX_MESSAGE_CHARS` |
| `src/lib/wordInput.ts` | `wordQuery`: is the input a Strong's number or a single word that is not a book or a translation code; `wordKeyAction`: which key does what. Browser-safe: the browser never calls `parseInput`, and `reference.ts` carries the KJV | books, translations |
| `GET /api/words` | Serves `words.json`, long-cached, behind the session gate | `sessionGate` |
| `src/app/useWords.ts` | Loads the words once and exposes `search` | `/api/words`, `wordSearch` |
| `src/app/WordCard.tsx`, `WordCandidates.tsx` | The card and the candidate list | `wordFormat`, `useMessageCopy` pattern |
| `src/app/page.tsx` | Routes a word input to the word flow; keys; log entry | all of the above |

`page.tsx` is already 1,300 lines. The word flow goes in its own components
and hook; the page only gains the routing and the key.

## Copy and terms

Added to `docs/ui-copy.md`:

- **word**: a Greek or Hebrew word that was looked up.
- **meaning**: its short Strong's definition, shown in the candidate list.
- **entry**: the whole of Strong's text for a word, copied as the last line of the post.
- **Words in this verse**: the panel.

The interface never says "concordance" or "lexicon". "Strong's" appears only
as the name of the source.

Keys, all on the empty box: Enter (copy again), `-` (word only), 1 to 9 (pick),
0 (search verses instead). `.` (Words in this verse, or its next nine), `←` and `→` (previous or next
verse in the panel). C, O and W were dropped while planning: no letter key
ever acts, for the reason above.

## Tests

- `wordSearch`: normalising (`agápē`, `Roo-akh`, `doonamis`); exact, starts-with
  and close ranks; a lone exact spelling lists and does not copy; an alias
  copies; pasted script copies; two exact matches across languages; ties
  broken by count; no match.
- Data: across every distinct KJV word, a list of modern English words and
  every word's own transliteration, nothing copies unless the spelling is an
  alias; every alias's spelling finds its word, except named exceptions.
- `wordRoute`: what the box does with `agape`, `katallage`, `hi`, `G26`, `john`.
- `wordFormat`: the post (script and id, transliteration, pronunciation, entry); word only
  (lines 1 to 3); with a reference on line 1; a Hebrew line 1; a long entry split into
  parts with the header repeated.
- `wordQuery`: `john`, `amp`, `rom 8 28` are left alone; `G26`, `h7307`, `agape`
  are words; two or more words are left alone. `wordKeyAction`: no letter key
  ever acts.
- Build script: a fixture of a few entries per language produces the expected
  `Word` rows, including the Greek accent rule and the Hebrew fallback.
- `/api/words`: refused without a session.

## Delivery

1. **Pull request 1**: data build, matching, the post, the card and candidate
   list, word only, log, `/diag` credits, `docs/ui-copy.md`, `PRODUCT.md`, a What's New
   entry.
2. **Pull request 2**: Words in this verse.

## Open risks

- **Mixlr and the scripts.** Line 1 of a Hebrew word begins with right-to-left
  script followed by the number (`רוּחַ H7307`), and the entry itself puts
  Hebrew before a bracketed Bible reference in 102 entries (counted as a Hebrew
  word, an optional `;` or `,`, then `(Book 1:2`; for example H2043 and
  H1721: `Or הָרָרִי; (2 Samuel 23:11), ...`). A chat may display these out of
  order. Nothing has been done about it and no invisible direction characters
  are added: the post is as Strong's wrote it. Before the first service, paste
  the two posts below (generated from `src/data/words.json`) into Mixlr and
  look at them on a phone and a laptop. Only if they break is there anything
  to change (for example the order of line 1), and that is a change to
  `wordHeader` only, decided after the test is run.

H7307:

```
רוּחַ H7307
ruach
roo'-akh
From H7306; wind; by resemblance breath, i.e. a sensible (or even violent) exhalation; figuratively, life, anger, unsubstantiality; by extension, a region of the sky; by resemblance spirit, but only of a rational being (including its expression and functions): - air, anger, blast, breath, × cool, courage, mind, × quarter, × side, spirit(-ual), tempest, × vain, (whirl-) wind(-y).
```

H2043:

```
הֲרָרִי H2043
harari
hah-raw-ree'
Or הָרָרִי; (2 Samuel 23:11), or הָארָרִי; (2 Samuel 23:34, last clause), apparently from H2042; a mountaineer: - Hararite.
```

- **By-ear misses.** The log will show how often a typed word finds nothing.
  The alias file is the first answer; AI help with spelling is a later
  decision, not part of this design.
- **Glosses are STEPBible's, not the translation's.** A row may read `he
  created` where the verse on screen says "created". The panel says so.
