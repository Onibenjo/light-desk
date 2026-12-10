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
  const list = { inputEmpty: true, showing: "list" as const, count: 4, verse: false };
  const card = { inputEmpty: true, showing: "card" as const, count: 0, verse: false };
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
    expect(wordKeyAction("Enter", { inputEmpty: true, showing: null, count: 0, verse: false })).toBeNull();
    expect(wordKeyAction("-", { inputEmpty: true, showing: null, count: 0, verse: false })).toBeNull();
  });
});

describe("wordKeyAction with a verse", () => {
  const none = { inputEmpty: true, showing: null, count: 0, verse: true };
  const panel = { inputEmpty: true, showing: "panel" as const, count: 9, verse: true };
  it("opens the panel on a full stop", () => {
    expect(wordKeyAction(".", none)).toEqual({ type: "panel" });
    expect(wordKeyAction(".", { ...none, showing: "card" })).toEqual({ type: "panel" });
    expect(wordKeyAction(".", panel)).toEqual({ type: "panel" });
  });
  it("leaves the full stop alone otherwise", () => {
    expect(wordKeyAction(".", { ...none, verse: false })).toBeNull();
    expect(wordKeyAction(".", { ...none, showing: "list" })).toBeNull();
    expect(wordKeyAction(".", { ...none, inputEmpty: false })).toBeNull();
    expect(wordKeyAction(".", { ...panel, inputEmpty: false })).toBeNull();
  });
  it("picks, steps and ignores the rest with the panel open", () => {
    expect(wordKeyAction("1", panel)).toEqual({ type: "pick", index: 0 });
    expect(wordKeyAction("9", panel)).toEqual({ type: "pick", index: 8 });
    expect(wordKeyAction("3", { ...panel, count: 2 })).toBeNull();
    expect(wordKeyAction("ArrowRight", panel)).toEqual({ type: "step", delta: 1 });
    expect(wordKeyAction("ArrowLeft", panel)).toEqual({ type: "step", delta: -1 });
    expect(wordKeyAction("Enter", panel)).toBeNull();
    expect(wordKeyAction("ArrowRight", { ...panel, inputEmpty: false })).toBeNull();
  });
  it("swallows + - and 0 with the panel open, so they neither act nor type", () => {
    for (const k of ["+", "-", "0"]) {
      expect(wordKeyAction(k, panel), k).toEqual({ type: "ignore" });
      expect(wordKeyAction(k, { ...panel, inputEmpty: false }), k).toBeNull();
    }
  });
  it("leaves + - and 0 as they were with the panel closed", () => {
    expect(wordKeyAction("+", none)).toBeNull(); // the page copies the next verse
    expect(wordKeyAction("+", { ...none, showing: "card" })).toBeNull();
    expect(wordKeyAction("-", { ...none, showing: "card" })).toEqual({ type: "wordOnly" });
    expect(wordKeyAction("0", { ...none, showing: "list", count: 4 })).toEqual({ type: "verses" });
    expect(wordKeyAction("-", none)).toBeNull();
    expect(wordKeyAction("0", none)).toBeNull();
  });
  it("does not open or page the panel while the desk is busy", () => {
    expect(wordKeyAction(".", { ...none, busy: true })).toBeNull();
    expect(wordKeyAction(".", { ...panel, busy: true })).toBeNull();
    expect(wordKeyAction(".", { ...none, busy: false })).toEqual({ type: "panel" });
  });
  it("does not step with the panel closed", () => {
    for (const showing of [null, "card", "list"] as const) {
      expect(wordKeyAction("ArrowRight", { ...none, showing })).toBeNull();
      expect(wordKeyAction("ArrowLeft", { ...none, showing })).toBeNull();
    }
  });
  it("never takes a letter", () => {
    for (const k of ["w", "W", "c", "p", "a"]) for (const showing of [null, "card", "list", "panel"] as const) expect(wordKeyAction(k, { ...none, showing, count: 9 }), k).toBeNull();
  });
});
