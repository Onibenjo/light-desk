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

/**
 * GET /api/words/verse?book=42&chapter=3&verse=16 — the Greek or Hebrew words
 * behind one verse (book is the index in BOOKS, as in /api/chapter). A verse
 * the KJV does not have is a 400, not an empty list.
 */
export async function GET(req: Request) {
  const s = await gate();
  if (s instanceof NextResponse) return s;

  const q = new URL(req.url).searchParams;
  const book = whole(q.get("book"));
  const chapter = whole(q.get("chapter"));
  const verse = whole(q.get("verse"));
  if (!verseWords[book]?.[chapter - 1]?.[verse - 1]) return NextResponse.json({ error: "bad ref" }, { status: 400 });

  return NextResponse.json({ words: wordsOfVerse(verseWords, book, chapter, verse) }, { headers: { "Cache-Control": "private, max-age=86400" } });
}
