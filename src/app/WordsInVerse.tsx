import type { PanelRow } from "@/lib/versePanel";
import Icon from "./Icon";

const MEANING_MAX = 80;

function short(meaning: string): string {
  return meaning.length > MEANING_MAX ? `${meaning.slice(0, MEANING_MAX - 1)}…` : meaning;
}

/** The Greek or Hebrew words behind a verse: pick one by number to copy its post. */
export function WordsInVerse({
  label,
  state,
  failure,
  rows,
  page,
  pages,
  canStep,
  onPick,
  onMore,
  onStep,
  onClose,
}: {
  label: string;
  state: "loading" | "ready" | "failed";
  failure?: string;
  rows: PanelRow[];
  page: number;
  pages: number;
  canStep: { back: boolean; forward: boolean };
  onPick: (row: PanelRow) => void;
  onMore: () => void;
  onStep: (delta: -1 | 1) => void;
  onClose: () => void;
}) {
  const stepping = canStep.back || canStep.forward;
  return (
    <section aria-label={`Words in ${label}`} className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="eyebrow flex items-center gap-2">
          <span className="tally" /> Words in this verse
          <span className="font-mono normal-case tracking-normal text-ink-300">{label}</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {stepping && (
            <>
              <button onClick={() => onStep(-1)} disabled={!canStep.back} className="btn btn-sm pointer-coarse:min-h-11">
                <span className="kbd hidden pointer-fine:inline-flex">←</span> Previous verse
              </button>
              <button onClick={() => onStep(1)} disabled={!canStep.forward} className="btn btn-sm pointer-coarse:min-h-11">
                Next verse <span className="kbd hidden pointer-fine:inline-flex">→</span>
              </button>
            </>
          )}
          <button onClick={onClose} aria-label="Close" className="btn btn-sm btn-quiet pointer-coarse:min-h-11">
            Close <span className="kbd hidden pointer-fine:inline-flex">Esc</span>
          </button>
        </div>
      </div>

      {state === "loading" && <p role="status" className="card px-4 py-4 font-text text-base text-ink-300">Loading the words in {label}…</p>}
      {state === "failed" && <p role="status" className="card px-4 py-4 font-text text-base text-bad-fg">{failure}</p>}
      {state === "ready" && rows.length === 0 && <p className="card px-4 py-4 font-text text-base text-ink-300">No words listed for {label}.</p>}

      {state === "ready" &&
        rows.map((row, i) => (
          <button
            key={`${row.word.id}-${i}`}
            onClick={() => onPick(row)}
            style={{ "--i": i } as React.CSSProperties}
            className="rise card card-hover group flex w-full items-center gap-4 px-4 py-4 text-left"
          >
            <span className="kbd h-9 min-w-9 shrink-0 text-[15px] group-hover:border-accent group-hover:text-accent-ink">{i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-text text-sm text-ink-300">{row.gloss}</span>
              <span className="display mt-1 block text-[26px]">
                {row.word.translit} <span className="text-ink-400">{row.word.script}</span>
              </span>
              <span className="mt-1 block font-text text-sm text-ink-400">{short(row.word.meaning)}</span>
            </span>
            <Icon name="forward" className="h-5 w-5 text-ink-500 transition-transform group-hover:translate-x-0.5 group-hover:text-accent-ink" />
          </button>
        ))}

      {state === "ready" && pages > 1 && (
        <button onClick={onMore} className="card card-hover group flex w-full items-center gap-4 px-4 py-4 text-left pointer-coarse:min-h-11">
          <span className="kbd h-9 min-w-9 shrink-0 text-[15px] group-hover:border-accent group-hover:text-accent-ink">.</span>
          <span className="min-w-0 flex-1 font-text text-base text-ink-300">Next nine</span>
          <span className="font-mono text-[11px] tracking-[0.14em] text-[var(--muted)]">
            {page + 1} of {pages}
          </span>
        </button>
      )}

      {state === "ready" && rows.length > 0 && (
        <p className="px-1 font-text text-sm text-[var(--muted)]">English here is word for word, so it may differ from your translation.</p>
      )}
    </section>
  );
}
