"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { matchesChord, formatChord, filterActions, opensGuide, runAction, type Action, type Chord } from "@/lib/shortcuts";

export type ShortcutGuide = { group: string; items: { keys: string; label: string }[] };

const OPEN_PALETTE: Chord = { key: "k", mod: true };
const OPEN_GUIDE: Chord = { key: "?" };

type View = "palette" | "guide";

const OPEN_EVENT = "ld:open-palette";

/** The palette's chord as this device writes it: ⌘K on a Mac, Ctrl+K on the church laptop. */
export function PaletteKey({ className = "kbd" }: { className?: string }) {
  const [isMac, setIsMac] = useState(false);
  useEffect(() => {
    // navigator doesn't exist during the server render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform) || /Mac/.test(navigator.userAgent));
  }, []);
  return <span className={className}>{formatChord(OPEN_PALETTE, isMac)}</span>;
}

/** Opens the palette from a control (the header's Search), for anyone who never learns ⌘K. */
export function openPalette() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export default function CommandPalette({ actions, guide = [] }: { actions: Action[]; guide?: ShortcutGuide[] }) {
  const [view, setView] = useState<View | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // Resolved after mount: navigator isn't available while rendering on the server.
  const [isMac, setIsMac] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const restoreTo = useRef<HTMLElement | null>(null);
  const listId = useId();

  useEffect(() => {
    // Read after hydration; navigator doesn't exist during the server render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform) || /Mac/.test(navigator.userAgent));
  }, []);

  const chord = useCallback((c: Chord) => formatChord(c, isMac), [isMac]);

  const open = useCallback(
    (v: View) => {
      // Going from the palette to the guide keeps the original spot: the
      // palette's own input is about to unmount.
      if (!view) restoreTo.current = document.activeElement as HTMLElement | null;
      setQuery("");
      setActive(0);
      setView(v);
    },
    [view],
  );

  const close = useCallback(() => {
    setView(null);
    // Send focus back where it came from, or a keyboard user is dumped at the top.
    restoreTo.current?.focus?.();
  }, []);

  // The palette offers the guide itself, for anyone who searches rather than presses "?".
  // Running it closes the palette first, which already put focus back, so only the view changes.
  const results = useMemo(() => {
    const showGuideView = () => {
      setQuery("");
      setActive(0);
      setView("guide");
    };
    const showGuide: Action = { id: "shortcuts", title: "Keyboard shortcuts", group: "Help", keywords: ["help", "?", "keys"], chord: OPEN_GUIDE, run: showGuideView };
    return filterActions([...actions, showGuide], query);
  }, [actions, query]);

  // Global openers. "?" types as usual in a text field that already has text in it.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (matchesChord(e, OPEN_PALETTE)) {
        e.preventDefault();
        if (view) close();
        else open("palette");
        return;
      }
      if (opensGuide(e, e.target instanceof HTMLElement ? e.target : null)) {
        e.preventDefault();
        open("guide");
      }
    }
    const onOpen = () => {
      if (!view) open("palette");
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, [open, close, view]);

  useEffect(() => {
    if (view === "palette") inputRef.current?.focus();
  }, [view]);

  if (!view) return null;

  // A disabled action leaves the palette open, so it is plain that nothing happened.
  const run = (a: Action) => {
    if (a.disabled) return;
    close();
    runAction(a);
  };

  function onGuideKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      return close();
    }
    // Close is the only focusable control in here, so Tab stays put.
    if (e.key === "Tab") e.preventDefault();
  }

  function onPaletteKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      return close();
    }
    // Only the input is focusable in here, so Tab has nowhere to go: hold it.
    if (e.key === "Tab") return e.preventDefault();
    if (e.key === "ArrowDown") {
      e.preventDefault();
      return setActive((i) => (results.length ? (i + 1) % results.length : 0));
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      return setActive((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const a = results[active];
      if (a) run(a);
    }
  }

  const titleId = `${listId}-title`;

  return (
    <div className="fade-in fixed inset-0 z-50 flex items-start justify-center bg-ink-950/75 p-4 pt-[12dvh] backdrop-blur-md" onMouseDown={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={view === "guide" ? onGuideKey : undefined}
        className="rise w-full max-w-xl overflow-hidden rounded-2xl border border-ink-600 bg-ink-900 shadow-[var(--lift),0_30px_80px_-30px_var(--accent-glow)]"
      >
        {view === "palette" ? (
          <>
            <h2 id={titleId} className="sr-only">
              Command palette
            </h2>
            <input
              ref={inputRef}
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={results[active] ? `${listId}-${results[active].id}` : undefined}
              aria-label="Search commands and messages"
              autoComplete="off"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onPaletteKey}
              placeholder="Search messages, songs to open, places to go…"
              className="w-full border-b border-ink-700 bg-transparent px-5 py-5 text-[19px] text-ink-50 outline-none placeholder:text-[var(--muted)]"
            />
            <ul id={listId} role="listbox" aria-label="Commands" className="max-h-[45dvh] overflow-y-auto p-1.5">
              {results.map((a, i) => (
                <li
                  key={a.id}
                  id={`${listId}-${a.id}`}
                  role="option"
                  aria-selected={i === active}
                  aria-disabled={a.disabled || undefined}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    run(a);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={`relative flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 font-ui text-[14px] ${a.disabled ? "cursor-default opacity-50" : "cursor-pointer"} ${i === active ? "bg-ink-800 text-ink-50 shadow-[var(--bevel)]" : "text-ink-300"}`}
                >
                  {i === active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-accent shadow-[0_0_10px_var(--accent-glow)]" />}
                  <span className="min-w-0">
                    {a.group && <span className="mr-2.5 font-mono text-[10px] font-medium tracking-[0.14em] text-[var(--muted)] uppercase">{a.group}</span>}
                    {a.title}
                  </span>
                  {a.chord && <span className="kbd shrink-0">{chord(a.chord)}</span>}
                </li>
              ))}
              {results.length === 0 && <li className="px-4 py-6 text-center text-sm text-[var(--muted)]">Nothing matches.</li>}
            </ul>
            <p role="status" aria-live="polite" className="border-t border-ink-700 bg-ink-950/50 px-5 py-2.5 font-mono text-[11px] text-[var(--muted)]">
              {results.length} {results.length === 1 ? "result" : "results"} · <span className="kbd">↑</span> <span className="kbd">↓</span> move ·{" "}
              <span className="kbd">↵</span> run · <span className="kbd">?</span> all shortcuts
            </p>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-ink-700 px-5 py-4">
              <h2 id={titleId} className="display text-[30px]">
                Keyboard shortcuts
              </h2>
              <button autoFocus onClick={close} className="btn btn-sm">
                Close
              </button>
            </div>
            <div className="max-h-[60dvh] space-y-5 overflow-y-auto px-5 py-4">
              <section className="space-y-1.5">
                <h3 className="eyebrow pb-1">Anywhere</h3>
                <Row keys={chord(OPEN_PALETTE)} label="Open the command palette" />
                <Row keys={chord(OPEN_GUIDE)} label="Show this list" />
                <Row keys="Esc" label="Close" />
              </section>
              {guide.map((g) => (
                <section key={g.group} className="space-y-1.5">
                  <h3 className="eyebrow pb-1">{g.group}</h3>
                  {g.items.map((it) => (
                    <Row key={it.label} keys={it.keys} label={it.label} />
                  ))}
                </section>
              ))}
              {actions.some((a) => a.chord) && (
                <section className="space-y-1.5">
                  <h3 className="eyebrow pb-1">Commands</h3>
                  {actions
                    .filter((a) => a.chord)
                    .map((a) => (
                      <Row key={a.id} keys={chord(a.chord!)} label={a.title} />
                    ))}
                </section>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Row({ keys, label }: { keys: string; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-ink-800 py-1.5 font-ui text-sm last:border-0">
      <span className="text-ink-300">{label}</span>
      <span className="kbd shrink-0">{keys}</span>
    </div>
  );
}
