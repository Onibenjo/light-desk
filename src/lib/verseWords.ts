/** One word of a verse: its English gloss in this verse, and its Strong's id (a word in words.json). */
export type VerseWord = [gloss: string, id: string];

/**
 * [book][chapter - 1][verse - 1] → the words of that verse. Books in the order of BOOKS;
 * chapters and verses in the KJV's standard numbering, which kjv.json shares
 * (tests/verseWordsData.test.ts checks every chapter's length).
 */
export type VerseWords = VerseWord[][][][];

/** The words of a verse, or [] when the book, chapter or verse is not there. */
export function wordsOfVerse(data: VerseWords, book: number, chapter: number, verse: number): VerseWord[] {
  return data[book]?.[chapter - 1]?.[verse - 1] ?? [];
}
