/**
 * Build src/data/words.json from the Strong's sources in scripts/.words-src/.
 *
 *   npm run words:build
 *
 * Sources and licences are listed in src/lib/wordSources.ts. The downloads are
 * git-ignored; only the built words.json is committed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildWords, tidy, type RawEntry } from "../src/lib/wordBuild.ts";

const SRC = join(import.meta.dirname, ".words-src");
const read = (name: string) => readFileSync(join(SRC, name), "utf8");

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
    const def = /<strongs_def>([\s\S]*?)<\/strongs_def>/.exec(chunk)?.[1] ?? "";
    const kjv = /<kjv_def>([\s\S]*?)<\/kjv_def>/.exec(chunk)?.[1] ?? "";
    out.push({
      id,
      lang: "Greek",
      script: attr(g, "unicode"),
      translit: attr(g, "translit"),
      meaning: greekText(def),
      kjv: greekText(kjv).replace(/^\s*:--/, ""),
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
      meaning: plain(/<meaning>([\s\S]*?)<\/meaning>/.exec(chunk)?.[1] ?? ""),
      kjv: plain(/<usage>([\s\S]*?)<\/usage>/.exec(chunk)?.[1] ?? ""),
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
  for (const f of ["tagnt1.txt", "tagnt2.txt"]) {
    for (const line of read(f).split("\n")) {
      const c = line.split("\t");
      // Words in the NA28 text only (marker starts with N), so variant readings are not double counted.
      if (!/^[A-Za-z0-9]{3}\.\d+\.\d+#\d+=N/.test(c[0])) continue;
      const m = /^G0*(\d+)/.exec(c[3] ?? "");
      if (m) bump(`G${m[1]}`);
    }
  }
  for (const f of ["tahot1.txt", "tahot2.txt", "tahot3.txt", "tahot4.txt"]) {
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

const total = (lang: string) => words.filter((w) => w.lang === lang).length;
const fallback = raw.filter((r) => !tidy(r.meaning) && tidy(r.kjv)).length;
console.log(`Greek ${total("Greek")}, Hebrew ${total("Hebrew")}, Aramaic ${total("Aramaic")}`);
console.log(`${fallback} entries used the KJV usage as their meaning`);
console.log(`${raw.length - words.length} source entries dropped (no meaning, no usage)`);
console.log(`${words.filter((w) => w.count === 0).length} words with count 0`);
