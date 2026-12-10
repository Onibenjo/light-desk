import { describe, it, expect } from "vitest";
import { wordQuery, wordKeyAction } from "../src/lib/wordInput";

describe("wordQuery", () => {
  it("reads Strong's numbers", () => {
    expect(wordQuery("G26")).toEqual({ kind: "strongs", id: "G26" });
    expect(wordQuery(" h7307 ")).toEqual({ kind: "strongs", id: "H7307" });
    expect(wordQuery("g 26")).toEqual({ kind: "strongs", id: "G26" });
    expect(wordQuery("G0026")).toEqual({ kind: "strongs", id: "G26" });
  });
  it("reads a single word", () => {
    expect(wordQuery("agape")).toEqual({ kind: "word", text: "agape" });
    expect(wordQuery(" Agápē, ")).toEqual({ kind: "word", text: "Agápē" });
    expect(wordQuery("roo-akh")).toEqual({ kind: "word", text: "roo-akh" });
    expect(wordQuery("ἀγάπη")).toEqual({ kind: "word", text: "ἀγάπη" });
  });
  it("leaves references, book names and translation codes alone", () => {
    for (const q of ["rom 8 28", "john", "jude", "ruth", "amp", "tpt", "1cor13v4", "ps23", "john3", "1cor", "1 cor", "2 tim", "1sam", "1 kings", "3 john", "love 3", "agape 1"]) expect(wordQuery(q), q).toBeNull();
  });
  it("strips surrounding quotes and full stops", () => {
    expect(wordQuery("“agape”")).toEqual({ kind: "word", text: "agape" });
    expect(wordQuery("agape.")).toEqual({ kind: "word", text: "agape" });
  });
  it("leaves descriptions and nothing alone", () => {
    for (const q of ["walk on snakes", "agape love", "", "  ", "a", "26"]) expect(wordQuery(q), q).toBeNull();
  });
});

describe("wordKeyAction", () => {
  const list = { inputEmpty: true, showing: "list" as const, count: 4 };
  const card = { inputEmpty: true, showing: "card" as const, count: 0 };
  it("picks a candidate by number", () => {
    expect(wordKeyAction("1", list)).toEqual({ type: "pick", index: 0 });
    expect(wordKeyAction("4", list)).toEqual({ type: "pick", index: 3 });
    expect(wordKeyAction("5", list)).toBeNull();
    expect(wordKeyAction("0", list)).toEqual({ type: "verses" });
  });
  it("copies again and word only from the card", () => {
    expect(wordKeyAction("Enter", card)).toEqual({ type: "again" });
    expect(wordKeyAction("-", card)).toEqual({ type: "wordOnly" });
    expect(wordKeyAction("1", card)).toBeNull();
  });
  it("ignores keys that belong to the other view", () => {
    expect(wordKeyAction("0", card)).toBeNull();
    expect(wordKeyAction("Enter", list)).toBeNull();
    expect(wordKeyAction("-", list)).toBeNull();
  });
  it("never takes a letter", () => {
    for (const k of ["c", "o", "w", "a", "C", "O"]) {
      expect(wordKeyAction(k, card), k).toBeNull();
      expect(wordKeyAction(k, list), k).toBeNull();
    }
  });
  it("does nothing once the operator has typed, or with nothing showing", () => {
    expect(wordKeyAction("Enter", { ...card, inputEmpty: false })).toBeNull();
    expect(wordKeyAction("1", { ...list, inputEmpty: false })).toBeNull();
    expect(wordKeyAction("Enter", { inputEmpty: true, showing: null, count: 0 })).toBeNull();
    expect(wordKeyAction("-", { inputEmpty: true, showing: null, count: 0 })).toBeNull();
  });
});
