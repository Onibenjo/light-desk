import { NextResponse } from "next/server";
import data from "@/data/verseWords.json";
import { gate } from "@/lib/sessionGate";
import { wordsOfVerse, type VerseWords } from "@/lib/verseWords";

export const runtime = "nodejs";

const verseWords = data as VerseWords;

/** A whole number from a query parameter, or NaN when it is missing or not one. */
function whole(value: string | null): number {
  return value !== null && /^\d+$/.test(value) ? Number(value) : NaN;
}

/** Shown on the desk as it stands, so it is a sentence for the volunteer. */
const NOT_IN_THE_BIBLE = "That verse isn't in the Bible — check the reference";

/**
 * GET /api/words/verse?book=42&chapter=3&verse=16 — the Greek or Hebrew words
 * behind one verse (book is the index in BOOKS, as in /api/chapter). A book or
 * chapter that does not exist, or a parameter that is not a whole number from
 * 1 (book from 0), is a 400. A verse past the chapter's last is an empty list:
 * the translation on screen may number a verse the words do not.
 */
export async function GET(req: Request) {
  const s = await gate();
  if (s instanceof NextResponse) return s;

  const q = new URL(req.url).searchParams;
  const book = whole(q.get("book"));
  const chapter = whole(q.get("chapter"));
  const verse = whole(q.get("verse"));
  if (!verseWords[book]?.[chapter - 1] || verse < 1 || Number.isNaN(verse)) return NextResponse.json({ error: NOT_IN_THE_BIBLE }, { status: 400 });

  return NextResponse.json({ words: wordsOfVerse(verseWords, book, chapter, verse) }, { headers: { "Cache-Control": "private, max-age=86400" } });
}
