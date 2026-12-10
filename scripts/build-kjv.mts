/**
 * Rebuild src/data/kjv.json so each entry is the verse and nothing else, in
 * standard numbering.
 *
 *   npm run kjv:build
 *
 * The wording, spelling, punctuation and capitals are the previous file's
 * wherever it has the verse. Two independent public KJV texts only say where
 * each verse ends (and supply the ten chapters the previous file numbered
 * differently). Every verse is proved: its letters equal a reference text's.
 *
 * The previous file is read from git, not copied into the tree, so the
 * repository carries one Bible. PREVIOUS is a commit that holds the file as it
 * was before the rebuild (the file had not changed since the project's first
 * commit, e1eee91); the build always starts from it, so it gives the same
 * result every time, also after the rebuilt file is committed.
 *
 * The reference texts are downloaded into scripts/.words-src/kjv/ (git-ignored);
 * README.md ("Rebuilding the KJV text") has the commands. Licences: both MIT.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { BOOKS } from "../src/lib/books.ts";
import { letters, rebuildChapter, stripFrame, tidyVerse, verseWithin } from "../src/lib/kjvBuild.ts";

const PREVIOUS = "3c750fe1551c7f48f97c4ad291a8a2739dbb17ab";

type SourceFile = { repo: string; path: string; commit: string; blob: string };

/** scrollmapper's single file, and aruljohn's one file per book (all at the same commit). */
const SCROLLMAPPER: SourceFile = {
  repo: "scrollmapper/bible_databases",
  path: "formats/json/KJV.json",
  commit: "59b18c5af5845728c275d5b7178ad0d024172b1f",
  blob: "dde33398a10d35e570e6614b8b27fbb5b6ca8a60",
};
const ARULJOHN = { repo: "aruljohn/Bible-kjv", commit: "a9aa4e55afbb3e095f57e4b14cd1f22c5ee8d7c9" };
/** git blob ids of aruljohn's files (the 66 books and Books.json), for `git hash-object`. */
const ARULJOHN_BLOBS: Record<string, string> = {
    "1Chronicles.json": "833d695e566689a91d8f091391fb12036837f730",
    "1Corinthians.json": "8da70a3fc8b95bf0a549215cb41f81178e509679",
    "1John.json": "c5e4a8226a8527bab2bd342ebac222f4ae1b34dd",
    "1Kings.json": "57938ae93f622abe888470e5a06eccf15728a675",
    "1Peter.json": "ce47dd937dd22cf6a35c09e1902550c65918f372",
    "1Samuel.json": "815271af29602f44e507c1020e3da12edc610000",
    "1Thessalonians.json": "6f340750a22170f49be2a8c94703312beb5d08fc",
    "1Timothy.json": "49beda545c169bd56ec6a0fb2a3dae07c701c099",
    "2Chronicles.json": "02f61121126820627c8e197f051e1df0496f417b",
    "2Corinthians.json": "941b53414b4dcbe120b4e6d2757bb1627edbdfe8",
    "2John.json": "45e69c14600a4dd64ab30978ec7af0fef2d1f3ad",
    "2Kings.json": "b1fe10366baba998b75b567e0e6f8bf5b525b360",
    "2Peter.json": "abd75e0a01496e90e043341363d98178967c8888",
    "2Samuel.json": "4a2510e78a9a70e8d802d8825b60ff63239b39e1",
    "2Thessalonians.json": "3727b5b589cd45f23a16f1297206e3398d77514f",
    "2Timothy.json": "cb3bb187d37c871661e5505c140a73a6b2495a09",
    "3John.json": "6dc94fd47566c59491dd997f25d60defab763328",
    "Acts.json": "d7aa9aabe3fdc747c8014223b8519f46cce93438",
    "Amos.json": "04035cecd5a797e81443fbfc72a40deeb0e748e7",
    "Books.json": "836014e87b0e5a030639f6307aaa766244bf7090",
    "Colossians.json": "69c725be21d87852b46fd39790d1eb4b1dee38a2",
    "Daniel.json": "c9c8ce736ad176593643a76e15d7f46b704081e1",
    "Deuteronomy.json": "26b399006eba6e2c388b8c6f721ad3e6bde28c7c",
    "Ecclesiastes.json": "a18829024fc904e646f56136bf26030d9f0d5acc",
    "Ephesians.json": "0310a9ba3371b3f34cfd733b89aae02a292d1ba1",
    "Esther.json": "6d0a9cbfe7273b366579f62374515baa727186c8",
    "Exodus.json": "f0dde712afdea89a1f4c97fe1e784941c061b03a",
    "Ezekiel.json": "8295b1c01c36f132e054a49ac851c7342a88dcdc",
    "Ezra.json": "f5cfc6d74969cfbbd49188ee62755ede985580b9",
    "Galatians.json": "958fba1cf96de0a786b3f1f5e664b9e799691742",
    "Genesis.json": "99266086fc538315168650256b5edf765970d2ad",
    "Habakkuk.json": "0aa8503cf03e1074aa201cb1e9f432250a7ee721",
    "Haggai.json": "54386229b4a5307ff1575d2e8b0a5303c2aa0b40",
    "Hebrews.json": "e493774bd077b522d0262384019a10c422c4bfd9",
    "Hosea.json": "1589c4cb9e7fb20028ca38e974002d6fd64faa33",
    "Isaiah.json": "e8ce32ca7356482b1497b891eedee5003fbf473b",
    "James.json": "fecafe17f9069b7d862a8bf391b5fb5eb1c50b0f",
    "Jeremiah.json": "0c6ecfd84126f519a9638512bf12ed179cc94520",
    "Job.json": "56f0ffd41c54d8132f336ce27e160baab296248f",
    "Joel.json": "bedb23facc3f522abe6172701bbaab41c87e0bae",
    "John.json": "ee39d28f58e10db68d3e00840a3d0114448ae1a0",
    "Jonah.json": "bea21d3dd0472bc942e2ee328d0a5883b3675608",
    "Joshua.json": "9417fbdc99e4e30cefebc19c7668036398903887",
    "Jude.json": "927cb05574f54b1396bca10fc6948b8274748abb",
    "Judges.json": "d12d0ca9fbca179844d66fe2d8eae3189135c2b7",
    "Lamentations.json": "11e0737a402183cd8e261ddda1a4959769d0f245",
    "Leviticus.json": "702c0143a0b53a50e31ea26dd2ddecfcccc340a8",
    "Luke.json": "4f820cd2d0c853f397fa1b69cc8ab54a273219b4",
    "Malachi.json": "f98460592f67994d6c3b991317688bc44cbd7761",
    "Mark.json": "5e0af851418fe809a01c60e9629e652394e7c01d",
    "Matthew.json": "f2e76feed97443975a5d20023a6f965085a77083",
    "Micah.json": "ddde38f23bea3065582d3a010d0354ccd060c044",
    "Nahum.json": "f17a8d0f4d8114e5873cdf65314d69774aed2d54",
    "Nehemiah.json": "7a86567d7a36cd893be402591853da1f985b6678",
    "Numbers.json": "fb105f91b043883620ff1431119a1dd500e51053",
    "Obadiah.json": "10a658f37a12b184021e91854bf859a7ffe8c74f",
    "Philemon.json": "fe55e47db3c01f5c2f61452448ed4b3613b03f5f",
    "Philippians.json": "ebff51c3ca0267c3f39c10ee86f343e3a3191ef7",
    "Proverbs.json": "1ca40bf0379bb5ab4aabf8e8e1075d6fa57b7448",
    "Psalms.json": "d221e0bad586a656349457259c818aab9b6a1700",
    "Revelation.json": "01e3dbb8b792ef6343395ab1b0e98880e5756b66",
    "Romans.json": "af208923871a77beb54e142fc7941464932c4a6b",
    "Ruth.json": "124faf2e8a2d9868b15970790511c8a66c607c71",
    "SongofSolomon.json": "56693671e73be368e45a9e6c2823eed620f003b2",
    "Titus.json": "ca8e931618f396bd1f2a66da7b4cca879bac4f2b",
    "Zechariah.json": "4134641931c533e2ef08b459c101cd521e8c6095",
    "Zephaniah.json": "d395ee2b9376363d9d04fff2f151459d0af92f5d",
};

/** Verses where neither reference matches the previous text; each is resolved by hand-checked rule, with its reason. */
const EXCEPTIONS: Record<string, string> = {
  "Joshua 19:2": "the previous file reads 'or Sheba', as some printings do; the references read 'and Sheba'. No note follows, so the previous reading is kept whole.",
  "Revelation 13:1": "the previous file put the first clause of the verse at the end of 12:18, across a chapter boundary. Joining it with the previous 13:1 gives \"...sea. And saw...\" (a full stop and a capital the KJV does not have), so the aruljohn text is used.",
};

const SRC = join(import.meta.dirname, ".words-src", "kjv");
type RefChapter = { chapter: number; verses: { verse: number; text: string }[] };
function readRef(rel: string): string {
  const file = join(SRC, rel);
  if (!existsSync(file)) throw new Error(`${file} is missing: see README.md, "Rebuilding the KJV text"`);
  const bytes = readFileSync(file);
  // The git blob id of the file, as `git hash-object` gives it: the download must be the pinned one.
  const blob = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
  const want = rel === "scrollmapper/KJV.json" ? SCROLLMAPPER.blob : ARULJOHN_BLOBS[rel.replace("aruljohn/", "")];
  if (blob !== want) throw new Error(`${file} has blob id ${blob}, expected ${want} (${rel.startsWith("aruljohn") ? ARULJOHN.repo + " at " + ARULJOHN.commit : SCROLLMAPPER.repo + " at " + SCROLLMAPPER.commit})`);
  return bytes.toString("utf8");
}
function fail(msg: string): never {
  console.error(`kjv:build failed: ${msg}`);
  process.exit(1);
}

// --- Inputs ---
const previous: string[][][] = JSON.parse(
  execFileSync("git", ["show", `${PREVIOUS}:src/data/kjv.json`], { maxBuffer: 64 << 20, encoding: "utf8" }),
);
const scroll: string[][][] = (JSON.parse(readRef("scrollmapper/KJV.json")).books as { name: string; chapters: RefChapter[] }[]).map((b, bi) =>
  b.chapters.map((c, ci) => {
    if (Number(c.chapter) !== ci + 1) fail(`scrollmapper ${BOOKS[bi]?.name ?? bi}: chapter numbers are not 1..n at index ${ci}`);
    c.verses.forEach((v, vi) => {
      if (Number(v.verse) !== vi + 1) fail(`scrollmapper ${BOOKS[bi]?.name ?? bi} ${ci + 1}: verse numbers are not 1..n`);
    });
    return c.verses.map((v) => v.text);
  }),
);
const order: string[] = JSON.parse(readRef("aruljohn/Books.json"));
if (order.length !== 66) fail("aruljohn/Books.json does not list 66 books");
const arul: string[][][] = order.map((name, i) => {
  if (name !== BOOKS[i].name) fail(`aruljohn book ${i} is ${name}, expected ${BOOKS[i].name}`);
  const file = name.replace(/ /g, "") + ".json";
  return (JSON.parse(readRef(`aruljohn/${file}`)).chapters as RefChapter[]).map((c, ci) => {
    if (Number(c.chapter) !== ci + 1) fail(`aruljohn ${name}: chapter numbers are not 1..n at index ${ci}`);
    c.verses.forEach((v, vi) => {
      if (Number(v.verse) !== vi + 1) fail(`${name} ${ci + 1}: verse numbers are not 1..n`);
    });
    return c.verses.map((v) => v.text);
  });
});

// --- The two references must have the same shape, and the right total ---
const shape = (t: string[][][]) => t.map((b) => b.map((c) => c.length));
if (JSON.stringify(shape(scroll)) !== JSON.stringify(shape(arul))) fail("the two reference texts have different shapes");
const total = arul.flat(2).length;
if (arul.length !== 66 || arul.flat().length !== 1189 || total !== 31102) fail(`the references have ${total} verses, expected 31102`);
if (previous.length !== 66) fail("the previous file does not have 66 books");

// --- Build ---
const result: string[][][] = [];
const byRule = { within: 0, rebuilt: 0, exception: 0 };
let viaScroll = 0;
let notes = 0, titles = 0, subscriptions = 0;
const rebuiltChapters: string[] = [];
const stepCounts: Record<string, { a: number; b: number; c: number }> = {};
const stepC: string[] = [];
const exceptionsUsed: string[] = [];
const unresolved: string[] = [];
const proofFailures: string[] = [];

for (let b = 0; b < 66; b++) {
  result.push([]);
  for (let c = 0; c < arul[b].length; c++) {
    const name = `${BOOKS[b].name} ${c + 1}`;
    const prev = previous[b]?.[c] ?? [];
    const out: string[] = [];
    result[b].push(out);
    const sameShape = prev.length === arul[b][c].length;
    const rebuilt = sameShape ? null : rebuildChapter(prev, arul[b][c], scroll[b][c]);
    if (!sameShape) stepCounts[name] = { a: 0, b: 0, c: 0 };
    if (!sameShape) rebuiltChapters.push(`${name}: previous ${prev.length} verses, standard ${arul[b][c].length}`);
    for (let v = 0; v < arul[b][c].length; v++) {
      const ref = `${name}:${v + 1}`;
      const a = arul[b][c][v];
      const s = scroll[b][c][v];
      const sLetters = letters(stripFrame(s));
      let text: string | null = null;
      let exception = false;
      if (sameShape) {
        const cur = stripFrame(prev[v]);
        const raw = prev[v];
        text = verseWithin(cur, a);
        if (text === null) {
          text = verseWithin(cur, stripFrame(s));
          if (text !== null) viaScroll++;
        }
        if (text !== null) {
          byRule.within++;
          if (/^\s*\[/.test(raw)) titles++;
          if (/«/.test(raw)) subscriptions++;
          if (tidyVerse(cur).length > tidyVerse(text).length) notes++;
        }
      } else {
        const r = rebuilt![v];
        if (r) {
          text = r.text;
          byRule.rebuilt++;
          stepCounts[name][r.step]++;
          if (r.step === "c") stepC.push(`${ref}: ${r.text}`);
        }
      }
      if (text === null) {
        if (EXCEPTIONS[ref] === undefined) {
          unresolved.push(`${ref}\n  previous:    ${prev[v]}\n  aruljohn:    ${a}\n  scrollmapper: ${s}`);
          text = "";
        } else {
          exception = true;
          byRule.exception++;
          exceptionsUsed.push(`${ref}: ${EXCEPTIONS[ref]}\n  previous:    ${prev[v]}\n  aruljohn:    ${a}\n  scrollmapper: ${s}`);
          text = ref === "Joshua 19:2" ? stripFrame(prev[v]) : a;
        }
      }
      text = tidyVerse(text);
      out.push(text);

      // The proof, for every verse.
      const problems: string[] = [];
      if (!text) problems.push("empty");
      if (!exception && letters(text) !== letters(a) && letters(text) !== sLetters) problems.push("letters differ from both references");
      if (/[«»\[\]{}]|\.\.\.|: Heb\.|: or,|: Gr\.|: Chaldee| etc\./.test(text)) problems.push("a note or bracket is left");
      if (!/[\p{L}.,;:!?)']$/u.test(text)) problems.push("does not end with a letter or . , ; : ! ? ) '");
      if (problems.length && text) proofFailures.push(`${ref}: ${problems.join("; ")}: ...${text.slice(-60)}`);
    }
  }
}

if (rebuiltChapters.length !== 10) fail(`${rebuiltChapters.length} chapters differ in verse count, expected exactly 10:\n${rebuiltChapters.join("\n")}`);
for (const key of Object.keys(EXCEPTIONS)) if (!exceptionsUsed.some((e) => e.startsWith(key + ":"))) fail(`exception ${key} was not needed`);
if (unresolved.length) fail(`${unresolved.length} verses match neither reference and are not in EXCEPTIONS:\n${unresolved.join("\n")}`);
if (proofFailures.length) fail(`${proofFailures.length} verses fail the proof:\n${proofFailures.slice(0, 30).join("\n")}`);
if (result.flat(2).length !== 31102) fail("the result does not have 31102 verses");

// --- Report ---
const count = (t: string[][][], re: RegExp) => (t.flat(2).join(" ").match(re) ?? []).length;
console.log(`verses: ${result.flat(2).length}; ${byRule.within} kept from the previous text (${viaScroll} of them ended by scrollmapper, the rest by aruljohn), ${byRule.rebuilt} rebuilt in chapters with a different verse count, ${byRule.exception} exceptions`);
console.log(`removed: ${notes} margin notes, ${titles} psalm titles, ${subscriptions} subscriptions`);
console.log(`LORD: ${count(previous, /\bLORD\b/g)} before (whole previous file), ${count(result, /\bLORD\b/g)} after; GOD: ${count(previous, /\bGOD\b/g)} before, ${count(result, /\bGOD\b/g)} after`);
console.log("rebuilt chapters:\n  " + rebuiltChapters.join("\n  "));
console.log("rebuilt chapters, verses by step (a: previous verse, b: two previous verses joined, c: the reference text):\n  " + Object.entries(stepCounts).map(([n, k]) => `${n}: a=${k.a} b=${k.b} c=${k.c}`).join("\n  "));
console.log("step c verses:\n  " + stepC.join("\n  "));
console.log("exceptions:\n" + exceptionsUsed.join("\n"));

writeFileSync(join(import.meta.dirname, "..", "src", "data", "kjv.json"), JSON.stringify(result));
console.log("wrote src/data/kjv.json");
