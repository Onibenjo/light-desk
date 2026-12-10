import { findBook } from "./books";
import { findTranslation } from "./translations";

export type WordQuery = { kind: "strongs"; id: string } | { kind: "word"; text: string };

/** Null means: not a word lookup, treat the input as today. */
export function wordQuery(input: string): WordQuery | null {
  const trimmed = input.trim();
  const strongs = /^([gh])\s?0*(\d{1,4})$/i.exec(trimmed);
  if (strongs) return { kind: "strongs", id: `${strongs[1].toUpperCase()}${strongs[2]}` };

  if (/[\p{N}\s]/u.test(trimmed)) return null;
  const text = trimmed.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, "");
  if (!/^[\p{L}\p{M}'’-]{2,}$/u.test(text)) return null;
  if (findBook(text) || findTranslation(text)) return null;
  return { kind: "word", text };
}

export type WordKeyAction =
  | { type: "pick"; index: number } // 0-based
  | { type: "verses" } // search verses instead
  | { type: "again" } // copy the word on screen again
  | { type: "wordOnly" };

/**
 * Keys that act on the word flow. Only ever fires with the box empty, and
 * never on a letter: focus returns to the box after every copy, so a letter
 * shortcut would swallow the first letter of the next word typed.
 */
export function wordKeyAction(
  key: string,
  ctx: { inputEmpty: boolean; showing: "card" | "list" | null; count: number },
): WordKeyAction | null {
  if (!ctx.inputEmpty) return null;
  if (ctx.showing === "list") {
    if (key === "0") return { type: "verses" };
    if (/^[1-9]$/.test(key) && Number(key) <= ctx.count) return { type: "pick", index: Number(key) - 1 };
    return null;
  }
  if (ctx.showing === "card") {
    if (key === "Enter") return { type: "again" };
    if (key === "-") return { type: "wordOnly" };
  }
  return null;
}
