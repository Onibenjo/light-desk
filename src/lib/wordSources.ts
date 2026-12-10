export type WordSource = { name: string; provides: string; url: string; licence: string };

export const WORD_SOURCES: WordSource[] = [
  {
    name: "Strong's Dictionary in XML with real Greek (Ulrik Sandborg-Petersen, MorphGNT)",
    provides: "Greek words, Strong's transliteration, definition and KJV usage",
    url: "https://github.com/morphgnt/strongs-dictionary-xml",
    licence: "Released under the Creative Commons CC0 waiver. Strong's text: Public Domain.",
  },
  {
    name: "OSHB Hebrew Lexicon, HebrewStrong.xml (Open Scriptures)",
    provides: "Hebrew and Aramaic words, Strong's transliteration, definition and KJV usage",
    url: "https://github.com/openscriptures/HebrewLexicon",
    licence:
      "Creative Commons Attribution 4.0 International. The actual text of Strong's Hebrew dictionary remains in the public domain. Credit: the Open Scriptures Hebrew Bible Project.",
  },
  {
    name: "STEPBible TBESH, Translators Brief lexicon of Extended Strongs for Hebrew",
    provides: "Modern Hebrew transliteration only (its meanings are not used)",
    url: "https://github.com/STEPBible/STEPBible-Data",
    licence: "CC BY 4.0. Data created by www.STEPBible.org based on work at Tyndale House Cambridge.",
  },
  {
    name: "STEPBible TAGNT, Translators Amalgamated Greek NT",
    provides: "How often each Greek word occurs in the New Testament (NA28 text)",
    url: "https://github.com/STEPBible/STEPBible-Data",
    licence: "CC BY 4.0. Data created by www.STEPBible.org based on work at Tyndale House Cambridge.",
  },
  {
    name: "STEPBible TAHOT, Translators Amalgamated Hebrew OT",
    provides: "How often each Hebrew and Aramaic word occurs in the Old Testament (Leningrad text)",
    url: "https://github.com/STEPBible/STEPBible-Data",
    licence: "CC BY 4.0. Data created by www.STEPBible.org based on work at Tyndale House Cambridge.",
  },
];
