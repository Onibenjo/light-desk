export type WordLang = "Greek" | "Hebrew" | "Aramaic";

export type Word = {
  id: string; // "G26", "H7307": letter + number, no leading zeros
  lang: WordLang;
  script: string; // "ἀγάπη"
  translit: string; // posted: "agapē"
  strongs: string; // Strong's own transliteration, a search key only
  meaning: string; // Strong's definition
  kjv: string; // KJV usage, shown, never posted; may be ""
  pron: string; // Strong's pronunciation ("dox'-ah"); "" when the source has none
  entry: string; // everything Strong's printed for the word, as one line: derivation, definition, ": - ", usage, notes
  count: number; // occurrences in the Bible; 0 when unknown
};
