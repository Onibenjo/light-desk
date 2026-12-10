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
  | { type: "wordOnly" }
  | { type: "panel" } // open Words in this verse, or its next nine
  | { type: "step"; delta: -1 | 1 } // previous or next verse, with the panel open
  | { type: "ignore" }; // swallowed: neither acts nor types (+ - 0 with the panel open)

/**
 * Keys that act on the word flow. Only ever fires with the box empty, and
 * never on a letter: focus returns to the box after every copy, so a letter
 * shortcut would swallow the first letter of the next word typed. `verse` is
 * true when a verse is on screen, or the card showing was picked from one.
 * `busy` is true while a lookup runs: `.` then waits, or it would open the
 * panel on the verse about to be replaced.
 */
export function wordKeyAction(
  key: string,
  ctx: { inputEmpty: boolean; showing: "card" | "list" | "panel" | null; count: number; verse: boolean; busy?: boolean },
): WordKeyAction | null {
  if (!ctx.inputEmpty) return null;
  if (key === ".") return ctx.verse && ctx.showing !== "list" && !ctx.busy ? { type: "panel" } : null;
  if (ctx.showing === "panel") {
    if (/^[1-9]$/.test(key) && Number(key) <= ctx.count) return { type: "pick", index: Number(key) - 1 };
    if (key === "ArrowRight") return { type: "step", delta: 1 };
    if (key === "ArrowLeft") return { type: "step", delta: -1 };
    // + would copy the next verse and close the panel, - and 0 belong to the card and the list.
    if (key === "+" || key === "-" || key === "0") return { type: "ignore" };
    return null;
  }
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
