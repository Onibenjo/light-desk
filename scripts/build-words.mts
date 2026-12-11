/**
 * Build src/data/words.json from the Strong's sources in scripts/.words-src/.
 *
 *   npm run words:build
 *
 * It also writes src/data/verseWords.json: for every verse of the KJV, the
 * Greek or Hebrew words behind it, numbered as the source numbers the KJV.
 *
 * Where each file came from is in SOURCE_FILES below: the repository, the path
 * in it, the commit it was downloaded at (the last commit to change that file,
 * found with the GitHub API on 2026-12-10) and its git blob id, so a download
 * can be checked with `git hash-object`. README.md ("Rebuilding the words")
 * has the download commands. Licences are in src/lib/wordSources.ts. The
 * downloads are git-ignored; only the built JSON is committed.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";
import { buildWords, cleanMeaning, subscriptionStart, tidy, uniqueWords, verseWordOf, type EntryParts, type RawEntry } from "../src/lib/wordBuild.ts";
import { BOOKS } from "../src/lib/books.ts";
import type { VerseWord, VerseWords } from "../src/lib/verseWords.ts";
import { countEnglish } from "../src/lib/englishWords.ts";

type SourceFile = { repo: string; path: string; commit: string; blob: string };

const SOURCE_FILES = {
  "strongsgreek.xml": {
    repo: "morphgnt/strongs-dictionary-xml",
    path: "strongsgreek.xml",
    commit: "d9bfaa0122fd92b908ba6521bf016a3a36fd9294",
    blob: "81b698b7141d8b17951a99086ecc4c67fec29884",
  },
  "HebrewStrong.xml": {
    repo: "openscriptures/HebrewLexicon",
    path: "HebrewStrong.xml",
    commit: "a961acd2be93a96696a3d328b2b01b4ab36d0039",
    blob: "6ea1abdaf8c095a634097014dea43428ea5f358f",
  },
  "tbesh.txt": {
    repo: "STEPBible/STEPBible-Data",
    path: "Lexicons/TBESH - Translators Brief lexicon of Extended Strongs for Hebrew - STEPBible.org CC BY.txt",
    commit: "5de0a47f35f0fc13dfe1430d104e5db8a4285f9c",
    blob: "df4dabb25973ed2df6fbdae0345b8cb446711e2f",
  },
  "tagnt1.txt": {
    repo: "STEPBible/STEPBible-Data",
    path: "Translators Amalgamated OT+NT/TAGNT Mat-Jhn - Translators Amalgamated Greek NT - STEPBible.org CC-BY.txt",
    commit: "5de0a47f35f0fc13dfe1430d104e5db8a4285f9c",
    blob: "3348f4ce1d1ca03405e2c3a5fd6a3cf1817fb9d6",
  },
  "tagnt2.txt": {
    repo: "STEPBible/STEPBible-Data",
    path: "Translators Amalgamated OT+NT/TAGNT Act-Rev - Translators Amalgamated Greek NT - STEPBible.org CC-BY.txt",
    commit: "5de0a47f35f0fc13dfe1430d104e5db8a4285f9c",
    blob: "08efc474124d3b243b73c1a681a244290d0ae05c",
  },
  "tahot1.txt": {
    repo: "STEPBible/STEPBible-Data",
    path: "Translators Amalgamated OT+NT/TAHOT Gen-Deu - Translators Amalgamated Hebrew OT - STEPBible.org CC BY.txt",
    commit: "5de0a47f35f0fc13dfe1430d104e5db8a4285f9c",
    blob: "c691187517bec96b56029fecf136ed33369133ca",
  },
  "tahot2.txt": {
    repo: "STEPBible/STEPBible-Data",
    path: "Translators Amalgamated OT+NT/TAHOT Jos-Est - Translators Amalgamated Hebrew OT - STEPBible.org CC BY.txt",
    commit: "5de0a47f35f0fc13dfe1430d104e5db8a4285f9c",
    blob: "0e3bf9b272ce086ee4f30518e08e257255ced550",
  },
  "tahot3.txt": {
    repo: "STEPBible/STEPBible-Data",
    path: "Translators Amalgamated OT+NT/TAHOT Job-Sng - Translators Amalgamated Hebrew OT - STEPBible.org CC BY.txt",
    commit: "5de0a47f35f0fc13dfe1430d104e5db8a4285f9c",
    blob: "afcfc456431ab760f239bf77bee6cb9b9892e590",
  },
  "tahot4.txt": {
    repo: "STEPBible/STEPBible-Data",
    path: "Translators Amalgamated OT+NT/TAHOT Isa-Mal - Translators Amalgamated Hebrew OT - STEPBible.org CC BY.txt",
    commit: "5de0a47f35f0fc13dfe1430d104e5db8a4285f9c",
    blob: "745a7241bf5aaf131155e3a6831a827c476eb3ee",
  },
} satisfies Record<string, SourceFile>;

const SRC = join(import.meta.dirname, ".words-src");
function read(name: keyof typeof SOURCE_FILES): string {
  const file = join(SRC, name);
  if (!existsSync(file)) {
    const { repo, path, commit } = SOURCE_FILES[name];
    throw new Error(`${file} is missing: download ${path} from ${repo} at ${commit} (README.md, "Rebuilding the words")`);
  }
  return readFileSync(file, "utf8");
}

const decode = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const attr = (tag: string, name: string) => decode(new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? "");
const num = (s: string) => s.replace(/^0+(?=\d)/, "");

// Entry text only: a few sources carry a stray "{" or "}" (a typo, not Strong's notation).
const noBraces = (s: string) => s.replace(/[{}]/g, "");

// --- Greek: morphgnt/strongs-dictionary-xml (CC0) ---
// `letters`: a cross-reference as "G1380" / "H175" (the entry) rather than its bare number (what `meaning` has always had).
function greekText(inner: string, letters = false): string {
  return decode(
    inner
      .replace(/<strongsref\b[^>]*>/g, (t) => (letters ? (attr(t, "language") === "HEBREW" ? "H" : "G") : "") + num(attr(t, "strongs")))
      .replace(/<greek\b[^>]*>/g, (t) => attr(t, "unicode"))
      .replace(/<pronunciation\b[^>]*>/g, (t) => (letters ? "" : attr(t, "strongs")))
      .replace(/<[^>]+>/g, ""),
  );
}
// What Strong's wrote for a word, in the source's order, as the entry's parts. `rest` is the entry's
// content after its headword (Greek: after the first <pronunciation/>; Hebrew: after the headword <w>).
// Text before the first of the three elements (an alternate form) goes in front of the derivation;
// text after the last (a "Compare ..." or "See ...", a usage that runs on) goes in `after`.
const ELEMENT = (tag: string) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`);
function splitEntry(rest: string, tags: [string, string, string]) {
  const found = tags.map((tag) => {
    const m = ELEMENT(tag).exec(rest);
    return m ? { inner: m[1], start: m.index, end: m.index + m[0].length } : null;
  });
  const present = found.filter((f) => f !== null);
  const first = present.length ? Math.min(...present.map((f) => f.start)) : rest.length;
  const last = present.length ? Math.max(...present.map((f) => f.end)) : rest.length;
  return { pre: rest.slice(0, first), derivation: found[0]?.inner ?? "", definition: found[1]?.inner ?? "", usage: found[2]?.inner ?? "", after: rest.slice(last) };
}
/** The entry's content as the source has it: from after the headword to the end of the entry. */
const entryBody = (chunk: string) => chunk.slice(0, Math.max(0, chunk.indexOf("</entry>")) || chunk.length);

// Element names treated as editing notes, and left out of the entry and of the proof (Hebrew; the Greek source has none).
const EDITING_NOTES = ["note"];
const dropNotes = (s: string) => EDITING_NOTES.reduce((t, n) => t.replace(new RegExp(`<${n}>[\\s\\S]*?</${n}>`, "g"), ""), s);

// For each word, its source content, so the build can prove the entry against it.
const sourceContent = new Map<string, { content: string; greek: boolean }>();

function readGreek(): RawEntry[] {
  const out: RawEntry[] = [];
  for (const chunk of read("strongsgreek.xml").split(/<entry strongs="/).slice(1)) {
    const id = `G${num(/^(\d+)/.exec(chunk)![1])}`;
    const g = /<greek\b[^>]*>/.exec(chunk)?.[0] ?? "";
    const derivation = /<strongs_derivation>([\s\S]*?)<\/strongs_derivation>/.exec(chunk)?.[1] ?? "";
    const def = greekText(/<strongs_def>([\s\S]*?)<\/strongs_def>/.exec(chunk)?.[1] ?? "");
    // KJV usage follows ":--". A few entries carry definition text before it
    // inside kjv_def; that text is the meaning when strongs_def is empty.
    const kjvDef = greekText(/<kjv_def>([\s\S]*?)<\/kjv_def>/.exec(chunk)?.[1] ?? "");
    const split = kjvDef.lastIndexOf(":--");
    const before = split >= 0 ? kjvDef.slice(0, split) : "";
    const kjv = (split >= 0 ? kjvDef.slice(split + 3) : kjvDef).replace(/^\s*-+/, "");
    const meaning = def.trim() ? def : before;

    // The whole entry: everything after the pronunciation, cross-references lettered.
    const body = entryBody(chunk);
    const pron = /<pronunciation\b[^>]*>/.exec(body);
    const rest = body.slice(pron ? pron.index + pron[0].length : 0);
    const parts = splitEntry(rest, ["strongs_derivation", "strongs_def", "kjv_def"]);
    const text = (x: string) => noBraces(greekText(x, true));
    // Each ":--" in the source is the seam before a usage: ": - ".
    const seams = (x: string) => x.replace(/^\s*:?-+/, "").replace(/:--/g, ": - ");
    const definition = text(parts.definition);
    const usage = text(parts.usage);
    const at = usage.lastIndexOf(":--");
    const entry: EntryParts = definition.trim()
      ? { derivation: "", definition, usage: seams(usage), after: "" }
      : { derivation: "", definition: at >= 0 ? seams(usage.slice(0, at)) : "", usage: seams(at >= 0 ? usage.slice(at + 3) : usage), after: "" };
    entry.derivation = [text(parts.pre), text(parts.derivation)].filter((x) => tidy(x)).join(" ");
    entry.after = text(parts.after);
    sourceContent.set(id, { content: rest, greek: true });
    out.push({
      id,
      lang: "Greek",
      script: attr(g, "unicode"),
      translit: attr(g, "translit"),
      meaning,
      kjv,
      derivation: greekText(derivation),
      pron: attr(pron?.[0] ?? "", "strongs"),
      entry,
    });
  }
  return out;
}

// --- Hebrew and Aramaic: openscriptures/HebrewLexicon HebrewStrong.xml (CC BY 4.0) ---
const plain = (inner: string) => decode(inner.replace(/<[^>]+>/g, ""));
// The entry's text: an editor's <note> dropped, a cross-reference as its number with the letter ("H7306").
const hebrewText = (inner: string) =>
  noBraces(decode(inner.replace(/<note>[\s\S]*?<\/note>/g, "").replace(/<w\b[^>]*>([^<]*)<\/w>/g, (t, text) => attr(t, "src") || text).replace(/<[^>]+>/g, "")));
function readHebrew(): RawEntry[] {
  const out: RawEntry[] = [];
  for (const chunk of read("HebrewStrong.xml").split(/<entry id="/).slice(1)) {
    const id = /^(H\d+)/.exec(chunk)![1];
    const w = /<w\b([^>]*)>([^<]*)<\/w>/.exec(chunk);
    if (!w) continue;
    // Everything after the headword is Strong's text for the word (an editor's <note> apart).
    const rest = entryBody(chunk).slice(w.index + w[0].length);
    const parts = splitEntry(rest, ["source", "meaning", "usage"]);
    sourceContent.set(id, { content: rest, greek: false });
    out.push({
      id,
      lang: attr(w[1], "xml:lang") === "arc" || /<source>\s*\(Aramaic\)/.test(chunk) ? "Aramaic" : "Hebrew",
      script: decode(w[2]),
      translit: attr(w[1], "xlit"),
      // <note> is an editor's correction note, not Strong's text.
      meaning: plain((/<meaning>([\s\S]*?)<\/meaning>/.exec(chunk)?.[1] ?? "").replace(/<note>[\s\S]*?<\/note>/g, "")),
      kjv: plain(/<usage>([\s\S]*?)<\/usage>/.exec(chunk)?.[1] ?? ""),
      derivation: plain(/<source>([\s\S]*?)<\/source>/.exec(chunk)?.[1] ?? ""),
      pron: attr(w[1], "pron"),
      entry: {
        derivation: [hebrewText(parts.pre), hebrewText(parts.derivation)].filter((x) => tidy(x)).join(" "),
        definition: hebrewText(parts.definition),
        usage: hebrewText(parts.usage),
        after: hebrewText(parts.after),
      },
    });
  }
  return out;
}

// --- Modern Hebrew transliteration: STEPBible TBESH (CC BY 4.0), transliteration column only ---
function readHebrewTranslit(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of read("tbesh.txt").split("\n")) {
    const c = line.split("\t");
    if (!/^H\d{4}$/.test(c[0])) continue;
    const id = `H${num(c[0].slice(1))}`;
    // The first row for a number is its main entry; later rows are name variants.
    if (!out[id] && c[4]) out[id] = c[4].replace(/\./g, "").trim();
  }
  return out;
}

// --- Occurrence counts: STEPBible TAGNT / TAHOT (CC BY 4.0) ---
function readCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  const bump = (id: string) => (counts[id] = (counts[id] ?? 0) + 1);
  for (const f of ["tagnt1.txt", "tagnt2.txt"] as const) {
    for (const line of read(f).split("\n")) {
      const c = line.split("\t");
      // Words in the NA28 text only (marker starts with N), so variant readings are not double counted.
      if (!/^[A-Za-z0-9]{3}\.\d+\.\d+#\d+=N/.test(c[0])) continue;
      const m = /^G0*(\d+)/.exec(c[3] ?? "");
      if (m) bump(`G${m[1]}`);
    }
  }
  for (const f of ["tahot1.txt", "tahot2.txt", "tahot3.txt", "tahot4.txt"] as const) {
    for (const line of read(f).split("\n")) {
      const c = line.split("\t");
      // Leningrad reading only (marker L); braces mark the word itself, not its prefixes.
      if (!/^[A-Za-z0-9]{3}\.\d+\.\d+#\d+=L$/.test(c[0])) continue;
      for (const m of (c[4] ?? "").matchAll(/\{H0*(\d+)/g)) bump(`H${m[1]}`);
    }
  }
  return counts;
}

// --- Words of each verse: STEPBible TAGNT / TAHOT (CC BY 4.0), English gloss and Strong's number only ---
// The source's book codes are the USFM codes in BOOKS, in mixed case ("Gen", "1Sa", "Sng").
function bookOf(code: string): number {
  const at = BOOKS.findIndex((b) => b.usfm === code.toUpperCase());
  if (at < 0) throw new Error(`The source has a book code that is not in BOOKS: ${code}`);
  return at;
}

/**
 * The word rows of one source file, in file order.
 * References are English (NRSV) numbering; the KJV's own reference, where it
 * differs, is in [square brackets] (Greek), and the Hebrew's is in (round
 * brackets), so the part before them is already the English one except where
 * square brackets give the KJV's. A verse 0 is a Psalm title, which the KJV
 * does not number.
 */
type SourceRow = { gloss: string; strongs: string; lemma: string; edition: string };
function* verseRows(file: keyof typeof SOURCE_FILES, greek: boolean): Generator<[book: number, chapter: number, verse: number, row: SourceRow]> {
  // Greek: keep a word when the KJV's text has it, whatever the edition letters
  // after "=" say about the others (N = Nestle-Aland, K = the KJV's Textus
  // Receptus, O = others; lower case = a minor spelling difference). So any K or
  // k counts: NKO, N(k)O, K, k, KO, ko ... but not N, n, O, o, NO, no.
  // Hebrew: the text the translators use: L (Leningrad, with any variant
  // notes in brackets), Q (the scribal correction the KJV follows) and R
  // (restored text); not X (extra words from the Greek) or V (other manuscripts).
  const ref = /^([A-Za-z0-9]{3})\.(\d+)\.(\d+)(?:\(\d+\.\d+\)|\[(\d+)\.(\d+)\]|\{[\d.]+\})?#\d+=(.*)$/;
  for (const line of read(file).split("\n")) {
    const c = line.split("\t");
    const m = ref.exec(c[0]);
    if (!m) continue;
    const keep = greek ? /[Kk]/.test(m[6]) : /^[LQR]/.test(m[6]);
    if (!keep) continue;
    const chapter = Number(m[4] ?? m[2]);
    const verse = Number(m[5] ?? m[3]);
    // Greek: gloss in column 3, "G0025=V-AAI-3S" in column 4. Hebrew: gloss in
    // column 4, tagging in column 5 with the root word in braces (the first, if two).
    const strongs = greek ? (c[3] ?? "") : (/\{(H\d+)/.exec(c[4] ?? "")?.[1] ?? "");
    // The dictionary form: Greek column 5 ("ἀγαπάω=to love"); Hebrew, the first
    // "{H1254A=בָּרָא=to create}" of the expanded tags in column 12.
    const lemma = greek ? (c[4] ?? "").split("=")[0] : (/\{H\d+[A-Za-z]?=([^=}]+)=/.exec(c[11] ?? "")?.[1] ?? "");
    yield [bookOf(m[1]), chapter, verse, { gloss: (greek ? c[2] : c[3]) ?? "", strongs, lemma, edition: m[6] }];
  }
}

function readVerseWords(
  wordList: { id: string; script: string }[],
): {
  data: VerseWords;
  outside: number;
  recovered: number;
  mapped: Map<string, string>;
  dropped: Map<string, { count: number; lemma: string }>;
  subscriptions: string[];
} {
  const known: ReadonlySet<string> = new Set(wordList.map((w) => w.id));
  // Words by language and script, exactly (Unicode-normalised, accents and case kept: a looser
  // match mapped the name Pyrrhus onto "fire-like"), for numbers STEPBible uses and words.json does not.
  const byKey = new Map<string, string[]>();
  for (const w of wordList) {
    const key = `${w.id[0]}:${w.script.normalize("NFC")}`;
    byKey.set(key, [...(byKey.get(key) ?? []), w.id]);
  }
  let recovered = 0;
  const mapped = new Map<string, string>(); // each number → id the lemma gave it
  const dropped = new Map<string, { count: number; lemma: string }>();
  const byScript = (lemma: string, lang: "G" | "H") => {
    // A few Greek rows give several forms ("ἔπω, ἐρῶ, εἶπον"); the first that names one word wins.
    for (const form of lemma.split(/,\s*/)) {
      const ids = byKey.get(`${lang}:${form.normalize("NFC")}`);
      if (ids?.length === 1) return ids[0];
    }
    return null;
  };
  // The chapters and verses are the source's own (the KJV's standard numbering, which
  // kjv.json also follows): a verse is there when the source has a row of the KJV's text in it.
  const rows: SourceRow[][][][] = BOOKS.map(() => []);
  let outside = 0;
  const files: [keyof typeof SOURCE_FILES, boolean][] = [
    ["tahot1.txt", false], ["tahot2.txt", false], ["tahot3.txt", false], ["tahot4.txt", false],
    ["tagnt1.txt", true], ["tagnt2.txt", true],
  ];
  for (const [file, greek] of files) {
    for (const [book, chapter, verse, row] of verseRows(file, greek)) {
      if (chapter < 1 || verse < 1) {
        outside++; // a Psalm title, which the KJV does not number
        continue;
      }
      ((rows[book][chapter - 1] ??= [])[verse - 1] ??= []).push(row);
    }
  }
  // The KJV's note after each of Paul's letters and Hebrews is in the source as words of the last verse.
  const subscriptions: string[] = [];
  rows.forEach((chapters, b) => {
    const last = chapters.at(-1)?.at(-1);
    if (!last) return;
    const at = subscriptionStart(last);
    if (at < last.length) {
      subscriptions.push(`${BOOKS[b].name} ${chapters.length}:${chapters.at(-1)!.length} (${last.length - at} words)`);
      last.splice(at);
    }
  });
  const wordOf = (row: SourceRow): VerseWord[] => {
    const word = verseWordOf(row, known, (lemma, lang) => {
      const id = byScript(lemma, lang);
      if (id) mapped.set(row.strongs.replace(/^([GH])0*(\d+).*/, "$1$2"), id);
      return id;
    });
    if (word && !known.has(row.strongs.replace(/^([GH])0*(\d+).*/, "$1$2"))) recovered++;
    if (word) return [word];
    const id = /^([GH])0*(\d+)/.exec(row.strongs);
    if (id && !known.has(`${id[1]}${id[2]}`)) {
      const key = `${id[1]}${id[2]}`;
      dropped.set(key, { count: (dropped.get(key)?.count ?? 0) + 1, lemma: row.lemma });
    }
    return [];
  };
  // A chapter or verse the source skips (none today) is still there, empty, so the numbering holds.
  const data: VerseWords = Array.from(rows, (chapters) =>
    Array.from(chapters, (verses) => Array.from(verses ?? [], (list) => uniqueWords((list ?? []).flatMap(wordOf)))),
  );
  return { data, outside, recovered, dropped, mapped, subscriptions };
}

/**
 * The proof that no entry lost or gained a word: the letters and digits of every entry equal those of
 * the same source content rendered by a second, deliberately simple function (tags stripped in document
 * order; editing notes dropped; a Greek word as its unicode form; a cross-reference as letter + number).
 */
function renderSimply(content: string, greek: boolean): string {
  let out = "";
  let skip: string | null = null; // the closing tag we are skipping to
  for (const piece of dropNotes(content).split(/(<[^>]*>)/)) {
    if (skip) {
      if (piece === skip) skip = null;
      continue;
    }
    if (!piece.startsWith("<")) out += decode(piece);
    else if (greek && piece.startsWith("<greek")) out += attr(piece, "unicode");
    else if (greek && piece.startsWith("<strongsref")) out += (attr(piece, "language") === "HEBREW" ? "H" : "G") + num(attr(piece, "strongs"));
    else if (!greek && piece.startsWith("<w") && attr(piece, "src")) {
      out += attr(piece, "src");
      skip = "</w>";
    }
  }
  return out;
}
const letters = (s: string) => (s.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]/gu) ?? []).join("");
function proveEntries(list: { id: string; entry: string }[]) {
  const failures = list.filter((w) => {
    const src = sourceContent.get(w.id)!;
    return letters(w.entry) !== letters(renderSimply(src.content, src.greek));
  });
  if (failures.length) throw new Error(`${failures.length} entries differ from their source, e.g. ${failures.slice(0, 5).map((w) => w.id).join(", ")}`);
  console.log(`proved ${list.length} entries against the source (editing notes left out: ${EDITING_NOTES.join(", ")})`);
}

const raw = [...readGreek(), ...readHebrew()];
const words = buildWords(raw, readHebrewTranslit(), readCounts());
proveEntries(words);
writeFileSync(
  join(import.meta.dirname, "../src/data/words.json"),
  "[\n" + words.map((w) => JSON.stringify(w)).join(",\n") + "\n]\n",
);

const total = (lang: string) => words.filter((w) => w.lang === lang).length;
const fallback = raw.filter((r) => !cleanMeaning(r.meaning, r.derivation) && tidy(r.kjv)).length;
console.log(`Greek ${total("Greek")}, Hebrew ${total("Hebrew")}, Aramaic ${total("Aramaic")}`);
console.log(`${fallback} entries used the KJV usage as their meaning`);
console.log(`${raw.length - words.length} source entries dropped (no meaning, no usage)`);
console.log(`${words.filter((w) => w.count === 0).length} words with count 0`);
const kept = raw.filter((r) => words.some((w) => w.id === r.id.replace(/^([GH])0*/, "$1")));
const lacking = (part: "derivation" | "definition" | "usage") => kept.filter((r) => !tidy(r.entry?.[part] ?? "")).length;
console.log(`${words.filter((w) => !w.pron).length} words without a pronunciation; entries lacking a derivation ${lacking("derivation")}, a definition ${lacking("definition")}, a usage ${lacking("usage")}`);

// verseWords.json: one compact line per book, in the order of BOOKS.
const verses = readVerseWords(words);
const verseFile = join(import.meta.dirname, "../src/data/verseWords.json");
writeFileSync(verseFile, "[\n" + verses.data.map((b) => JSON.stringify(b)).join(",\n") + "\n]\n");
console.log(`mappings: ${[...verses.mapped].map(([n, id]) => `${n}→${id}`).join(" ")}`);
const droppedRows = [...verses.dropped.values()].reduce((n, d) => n + d.count, 0);
console.log(`${verses.recovered} rows with a number words.json lacks were found by their dictionary form, ${droppedRows} still dropped; most frequent:`);
for (const lang of ["G", "H"]) {
  [...verses.dropped.entries()].filter(([id]) => id[0] === lang).sort((a, b) => b[1].count - a[1].count).slice(0, 10).forEach(([id, d]) => console.log(`  ${id} ${d.count} ${d.lemma}`));
}
const all = verses.data.flat(2);
const none = all.filter((v) => v.length === 0).length;
console.log(`${all.length - none} verses with words, ${none} verses with none, ${verses.outside} source words outside the KJV's verses (Psalm titles)`);
console.log(`subscriptions left out: ${verses.subscriptions.join("; ")}`);
console.log(`verses in each book: ${verses.data.map((ch, b) => `${BOOKS[b].usfm} ${ch.flat().length}`).join(", ")}`);
console.log(`verseWords.json ${statSync(verseFile).size} bytes, ${gzipSync(readFileSync(verseFile)).length} gzipped`);

// englishWords.json: each English word of the verse data → the words it stands for, most-used first.
const english = countEnglish(verses.data);
const known = new Set(words.map((w) => w.id));
const unknown = Object.values(english).flat().find(([id]) => !known.has(id));
if (unknown) throw new Error(`englishWords.json names ${unknown[0]}, which words.json lacks`);
const englishFile = join(import.meta.dirname, "../src/data/englishWords.json");
writeFileSync(englishFile, "{\n" + Object.entries(english).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}\n");
console.log(`englishWords.json ${Object.keys(english).length} English words, ${statSync(englishFile).size} bytes, ${gzipSync(readFileSync(englishFile)).length} gzipped`);
if (none <= 40) {
  verses.data.forEach((ch, b) => ch.forEach((vs, c) => vs.forEach((v, i) => v.length === 0 && console.log(`  no words: ${BOOKS[b].name} ${c + 1}:${i + 1}`))));
}
