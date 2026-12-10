import type { Word, WordLang } from "./wordTypes";

export type RawEntry = { id: string; lang: WordLang; script: string; translit: string; meaning: string; kjv: string };

const ACCENTS = /[̀́̂͂]/g;

/** Strong's Greek transliteration without accents; long-vowel macrons stay. */
export function postedGreek(strongsTranslit: string): string {
  return strongsTranslit.normalize("NFD").replace(ACCENTS, "").normalize("NFC");
}

/** Collapse whitespace and trim; nothing else is touched. */
export function tidy(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function normaliseId(id: string): string {
  const m = /^([GH])0*(\d+)/i.exec(id.trim());
  return m ? `${m[1].toUpperCase()}${m[2]}` : id.trim();
}

const idOrder = (id: string) => [id[0], Number(id.slice(1))] as const;

export function buildWords(raw: RawEntry[], hebrewTranslit: Record<string, string>, counts: Record<string, number>): Word[] {
  const words: Word[] = [];
  for (const r of raw) {
    const id = normaliseId(r.id);
    const kjv = tidy(r.kjv);
    const meaning = tidy(r.meaning) || kjv;
    if (!meaning) continue;
    const strongs = tidy(r.translit);
    const translit = r.lang === "Greek" ? postedGreek(strongs) : hebrewTranslit[id] || strongs;
    words.push({ id, lang: r.lang, script: tidy(r.script), translit, strongs, meaning, kjv, count: counts[id] ?? 0 });
  }
  return words.sort((a, b) => {
    const [la, na] = idOrder(a.id);
    const [lb, nb] = idOrder(b.id);
    return la === lb ? na - nb : la < lb ? -1 : 1;
  });
}
