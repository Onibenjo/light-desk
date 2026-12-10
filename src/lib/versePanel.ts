import type { VerseWord } from "./verseWords";
import type { Word } from "./wordTypes";

export const PANEL_SIZE = 9;

export type PanelRow = { gloss: string; word: Word };

/** The verse's words in order, each with its Strong's entry; an id the words do not have is left out. */
export function panelRows(entries: VerseWord[], byId: (id: string) => Word | null): PanelRow[] {
  const rows: PanelRow[] = [];
  for (const [gloss, id] of entries) {
    const word = byId(id);
    if (word) rows.push({ gloss, word });
  }
  return rows;
}

/** One page of nine rows. A page past the end wraps to the first. */
export function panelPage(rows: PanelRow[], page: number): { rows: PanelRow[]; page: number; pages: number } {
  const pages = Math.ceil(rows.length / PANEL_SIZE);
  if (pages === 0) return { rows: [], page: 0, pages: 0 };
  const at = ((page % pages) + pages) % pages;
  return { rows: rows.slice(at * PANEL_SIZE, (at + 1) * PANEL_SIZE), page: at, pages };
}

/** The verses a result covers: verseStart..verseEnd, or 1..last for a whole chapter (verseStart 0). */
export function verseSpan(ref: { verseStart: number; verseEnd: number }, lastVerse: number): { first: number; last: number } {
  if (ref.verseStart === 0) return { first: 1, last: Math.max(1, lastVerse) };
  return { first: ref.verseStart, last: Math.max(ref.verseStart, ref.verseEnd) };
}

/** The verse one step along, held to the span. */
export function stepVerse(verse: number, delta: -1 | 1, span: { first: number; last: number }): number {
  return Math.min(span.last, Math.max(span.first, verse + delta));
}

/** One verse, never a range: "John 3:16". */
export function verseLabel(bookName: string, chapter: number, verse: number): string {
  return `${bookName} ${chapter}:${verse}`;
}
