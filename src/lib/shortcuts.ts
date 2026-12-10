// Keyboard plumbing for the command palette. Kept free of React and the DOM so
// the fiddly parts — modifier matching, platform glyphs, ranking — are testable.

/** `mod` means Cmd on a Mac and Ctrl everywhere else, so one binding covers both. */
export type Chord = { key: string; mod?: boolean };

export type Action = {
  id: string;
  title: string;
  keywords?: string[];
  chord?: Chord;
  group?: string;
  /** Listed, but greyed and not run: something on screen makes it the wrong thing to do just now. */
  disabled?: boolean;
  run: () => void;
};

/** Runs an action unless it is disabled; true when it ran. */
export function runAction(a: Action): boolean {
  if (a.disabled) return false;
  a.run();
  return true;
}

type KeyPress = { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

export function matchesChord(e: KeyPress, chord: Chord): boolean {
  if (e.key.toLowerCase() !== chord.key.toLowerCase()) return false;
  const mod = e.metaKey || e.ctrlKey;
  if (mod !== Boolean(chord.mod)) return false;
  // Any modifier the chord didn't ask for means the user meant something else.
  if (e.altKey) return false;
  // "?" is Shift+/ on most layouts, so shift is only disqualifying for mod chords.
  if (chord.mod && e.shiftKey) return false;
  return true;
}

const NAMED: Record<string, { mac: string; other: string }> = {
  Escape: { mac: "Esc", other: "Esc" },
  Enter: { mac: "↵", other: "↵" },
  ArrowUp: { mac: "↑", other: "↑" },
  ArrowDown: { mac: "↓", other: "↓" },
};

export function formatChord(chord: Chord, isMac: boolean): string {
  const named = NAMED[chord.key];
  const key = named ? (isMac ? named.mac : named.other) : chord.key.length === 1 ? chord.key.toUpperCase() : chord.key;
  if (!chord.mod) return key;
  return isMac ? `⌘${key}` : `Ctrl+${key}`;
}

/** Title matches first, then keyword-only matches; original order kept within each. */
export function filterActions(actions: Action[], query: string): Action[] {
  const q = query.trim().toLowerCase();
  if (!q) return actions;
  const byTitle: Action[] = [];
  const byKeyword: Action[] = [];
  for (const a of actions) {
    if (a.title.toLowerCase().includes(q)) byTitle.push(a);
    else if (a.keywords?.some((k) => k.toLowerCase().includes(q))) byKeyword.push(a);
  }
  return [...byTitle, ...byKeyword];
}

/** True where a bare-key shortcut would steal a character the user is typing. */
export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName ?? "");
}

type Target = { tagName?: string; isContentEditable?: boolean; value?: string; textContent?: string | null };

/**
 * True when a key press should open the shortcut guide rather than type.
 *
 * The desk keeps the cursor in the reference box, so "?" has to work from a
 * text field or the hint beneath the box is a lie. It does, but only while the
 * field is empty: no reference or search starts with "?", and once there is
 * text in the box the key types as usual. A select is left alone.
 */
export function opensGuide(e: KeyPress, target: Target | null | undefined): boolean {
  if (!matchesChord(e, { key: "?" })) return false;
  if (!isTypingTarget(target)) return true;
  if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") return !target.value;
  if (target?.isContentEditable) return !target.textContent;
  return false;
}
