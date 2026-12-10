/**
 * Build src/data/words.json and src/data/wordEnglish.json from the Strong's
 * sources in scripts/.words-src/.
 *
 *   npm run words:build
 *
 * Where each file came from is in SOURCE_FILES below: the repository, the path
 * in it, the commit it was downloaded at (the last commit to change that file,
 * found with the GitHub API on 2026-12-10) and its git blob id, so a download
 * can be checked with `git hash-object`. README.md ("Rebuilding the words")
 * has the download commands. Licences are in src/lib/wordSources.ts. The
 * downloads are git-ignored; only the built JSON is committed.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildWords, cleanMeaning, tidy, type RawEntry } from "../src/lib/wordBuild.ts";
import { normalizeWord } from "../src/lib/wordSearch.ts";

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

// --- Greek: morphgnt/strongs-dictionary-xml (CC0) ---
function greekText(inner: string): string {
  return decode(
    inner
      .replace(/<strongsref\b[^>]*>/g, (t) => num(attr(t, "strongs")))
      .replace(/<greek\b[^>]*>/g, (t) => attr(t, "unicode"))
      .replace(/<pronunciation\b[^>]*>/g, (t) => attr(t, "strongs"))
      .replace(/<[^>]+>/g, ""),
  );
}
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
    out.push({
      id,
      lang: "Greek",
      script: attr(g, "unicode"),
      translit: attr(g, "translit"),
      meaning: def.trim() ? def : before,
      kjv,
      derivation: greekText(derivation),
    });
  }
  return out;
}

// --- Hebrew and Aramaic: openscriptures/HebrewLexicon HebrewStrong.xml (CC BY 4.0) ---
const plain = (inner: string) => decode(inner.replace(/<[^>]+>/g, ""));
function readHebrew(): RawEntry[] {
  const out: RawEntry[] = [];
  for (const chunk of read("HebrewStrong.xml").split(/<entry id="/).slice(1)) {
    const id = /^(H\d+)/.exec(chunk)![1];
    const w = /<w\b([^>]*)>([^<]*)<\/w>/.exec(chunk);
    if (!w) continue;
    out.push({
      id,
      lang: attr(w[1], "xml:lang") === "arc" || /<source>\s*\(Aramaic\)/.test(chunk) ? "Aramaic" : "Hebrew",
      script: decode(w[2]),
      translit: attr(w[1], "xlit"),
      // <note> is an editor's correction note, not Strong's text.
      meaning: plain((/<meaning>([\s\S]*?)<\/meaning>/.exec(chunk)?.[1] ?? "").replace(/<note>[\s\S]*?<\/note>/g, "")),
      kjv: plain(/<usage>([\s\S]*?)<\/usage>/.exec(chunk)?.[1] ?? ""),
      derivation: plain(/<source>([\s\S]*?)<\/source>/.exec(chunk)?.[1] ?? ""),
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

const raw = [...readGreek(), ...readHebrew()];
const words = buildWords(raw, readHebrewTranslit(), readCounts());
writeFileSync(
  join(import.meta.dirname, "../src/data/words.json"),
  "[\n" + words.map((w) => JSON.stringify(w)).join(",\n") + "\n]\n",
);

// Every search key that is also an English word in the bundled KJV (verse text
// and its notes): typed alone, such a key shows the list and never copies.
type Verses = string[][][];
const kjv = JSON.parse(readFileSync(join(import.meta.dirname, "../src/data/kjv.json"), "utf8")) as Verses;
const english = new Set<string>();
for (const verse of kjv.flat(2)) {
  for (const token of verse.split(/\s+/)) {
    english.add(normalizeWord(token));
    for (const part of token.match(/\p{L}+/gu) ?? []) english.add(normalizeWord(part));
  }
}
const keys = new Set(words.flatMap((w) => [normalizeWord(w.translit), normalizeWord(w.strongs)]));
const shared = [...english].filter((k) => k && keys.has(k)).sort();
writeFileSync(join(import.meta.dirname, "../src/data/wordEnglish.json"), JSON.stringify(shared) + "\n");

const total = (lang: string) => words.filter((w) => w.lang === lang).length;
const fallback = raw.filter((r) => !cleanMeaning(r.meaning, r.derivation) && tidy(r.kjv)).length;
console.log(`Greek ${total("Greek")}, Hebrew ${total("Hebrew")}, Aramaic ${total("Aramaic")}`);
console.log(`${fallback} entries used the KJV usage as their meaning`);
console.log(`${raw.length - words.length} source entries dropped (no meaning, no usage)`);
console.log(`${words.filter((w) => w.count === 0).length} words with count 0`);
console.log(`${shared.length} search keys are also English words in the KJV`);
