import { describe, it, expect } from "vitest";
import { letters, stripFrame, verseWithin, tidyVerse, rebuildChapter } from "../src/lib/kjvBuild";

describe("verseWithin", () => {
  it("drops a margin note and keeps the verse's own punctuation and capitals", () => {
    expect(verseWithin("And God divided the light from the darkness. the light from...: Heb. between the light and between the darkness", "And God divided the light from the darkness."))
      .toBe("And God divided the light from the darkness.");
    expect(verseWithin("and let it divide the waters from the waters. firmament: Heb. expansion", "and let it divide the waters from the waters."))
      .toBe("and let it divide the waters from the waters.");
    expect(verseWithin("The LORD is my shepherd; I shall not want.", "The Lord is my shepherd I shall not want."))
      .toBe("The LORD is my shepherd; I shall not want.");
  });
  it("keeps closing punctuation that follows the last word", () => {
    expect(verseWithin("Lovest thou me?) and he said. note: or, x", "Lovest thou me and he said")).toBe("Lovest thou me?) and he said.");
    expect(verseWithin("are they not written in the book of Jasher?", "are they not written in the book of Jasher?")).toBe("are they not written in the book of Jasher?");
  });
  it("returns the whole text when there is no note", () => {
    expect(verseWithin("Jesus wept.", "Jesus wept.")).toBe("Jesus wept.");
  });
  it("returns null when the text does not begin with the reference's letters", () => {
    expect(verseWithin("And saw a beast rise up out of the sea", "And I stood upon the sand of the sea, and saw a beast")).toBeNull();
    expect(verseWithin("Beersheba, or Sheba, and Moladah,", "Beersheba, and Sheba, and Moladah,")).toBeNull();
  });
  it("does not stop early when the verse repeats its own opening words", () => {
    expect(verseWithin("Holy, holy, holy, Lord God Almighty. holy: Gr. x", "Holy, holy, holy, Lord God Almighty.")).toBe("Holy, holy, holy, Lord God Almighty.");
  });
  it("does not stop early or late when a note repeats words of the verse", () => {
    expect(verseWithin("Jesus wept. Jesus wept: Gr. x", "Jesus wept.")).toBe("Jesus wept.");
    expect(verseWithin("Jesus wept. Jesus wept. wept: Gr. x", "Jesus wept. Jesus wept")).toBe("Jesus wept. Jesus wept.");
  });
  it("is null when the text ends before the reference does, or inside a word", () => {
    expect(verseWithin("Jesus wept", "Jesus wept bitterly")).toBeNull();
    expect(verseWithin("Jesus weptx", "Jesus wept")).toBeNull();
  });
});

describe("stripFrame, letters, tidyVerse", () => {
  it("removes a psalm title and a subscription", () => {
    expect(stripFrame("[A Psalm of David.] The LORD is my shepherd; I shall not want.")).toBe("The LORD is my shepherd; I shall not want.");
    expect(stripFrame("for ever. Amen. «Written to the Romans from Corinthus.»")).toBe("for ever. Amen.");
  });
  it("compares on letters alone", () => {
    expect(letters("The LORD’s, name!")).toBe("thelordsname");
  });
  it("straightens quotes and spacing", () => {
    expect(tidyVerse(" the LORD’s  name ")).toBe("the LORD's name");
  });
});

describe("stripFrame, Psalm 119 headings", () => {
  it("removes a letter heading, with or without the Hebrew letter", () => {
    expect(stripFrame("ALEPH. Blessed are the undefiled in the way")).toBe("Blessed are the undefiled in the way");
    expect(stripFrame("\u05D0 ALEPH. Blessed are the undefiled in the way")).toBe("Blessed are the undefiled in the way");
    expect(stripFrame("HE. Teach me, O LORD")).toBe("Teach me, O LORD");
  });
  it("leaves a verse that merely begins with capitals", () => {
    expect(stripFrame("LORD, how are they increased")).toBe("LORD, how are they increased");
    expect(stripFrame("GOD is the LORD")).toBe("GOD is the LORD");
  });
});

describe("rebuildChapter", () => {
  const A = ["One a.", "Two b.", "Three c."];
  it("takes a verse the previous chapter lacks from the reference, and shifts the rest", () => {
    // previous lacks verse 1; its verses 1 and 2 are the standard 2 and 3
    const out = rebuildChapter(["Two b.", "Three c."], A, A);
    expect(out.map((v) => v?.step)).toEqual(["c", "a", "a"]);
    expect(out.map((v) => v?.text)).toEqual(A);
  });
  it("rejoins a verse the previous chapter split in two", () => {
    const out = rebuildChapter(["One a.", "Two", "b.", "Three c."], A, A);
    expect(out.map((v) => v?.text)).toEqual(A);
    expect(out[1]?.step).toBe("b");
  });
  it("lowers the capital that began the second piece of a joined verse, unless the verse has one there", () => {
    const lower = rebuildChapter(["Walked in the way:", "Nevertheless the high places", "Next."], ["Walked in the way: nevertheless the high places", "Next."], ["Walked in the way: nevertheless the high places", "Next."]);
    expect(lower[0]).toEqual({ text: "Walked in the way: nevertheless the high places", step: "b" });
    const keep = rebuildChapter(["Face to face.", "Peace be to thee."], ["Face to face. Peace be to thee."], ["Face to face. Peace be to thee."]);
    expect(keep[0]).toEqual({ text: "Face to face. Peace be to thee.", step: "b" });
  });
  it("keeps the previous text's spelling when the references disagree", () => {
    const out = rebuildChapter(["Of Judaea, and note: or, x"], ["Of Judaea,"], ["Of Judea,"]);
    expect(out).toEqual([{ text: "Of Judaea,", step: "a" }]);
  });
  it("gives the reference only when both references agree, else null", () => {
    expect(rebuildChapter([], ["Of Judaea,"], ["Of Judea,"])).toEqual([null]);
    expect(rebuildChapter([], ["Of Caesar,"], ["Of Caesar,"])).toEqual([{ text: "Of Caesar,", step: "c" }]);
  });
});
