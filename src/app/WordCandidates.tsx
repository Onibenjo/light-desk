import type { Word } from "@/lib/wordTypes";
import type { WordMatch } from "@/lib/wordSearch";
import Icon from "./Icon";

const MEANING_MAX = 80;

function short(meaning: string): string {
  return meaning.length > MEANING_MAX ? `${meaning.slice(0, MEANING_MAX - 1)}…` : meaning;
}

/** Words that could be what was typed: pick one by number, or go back to the verses. */
export function WordCandidates({
  query,
  matches,
  onPick,
  onSearchVerses,
}: {
  query: string;
  matches: WordMatch[];
  onPick: (word: Word) => void;
  onSearchVerses: () => void;
}) {
  return (
    <section className="space-y-2.5">
      <h2 className="eyebrow flex items-center gap-2">
        <span className="tally" /> Possible words
      </h2>
      {matches.map(({ word, english }, i) => (
        <button
          key={word.id}
          onClick={() => onPick(word)}
          style={{ "--i": i } as React.CSSProperties}
          className="rise card card-hover group flex w-full items-center gap-4 px-4 py-4 text-left"
        >
          <span className="kbd h-9 min-w-9 shrink-0 text-[15px] group-hover:border-accent group-hover:text-accent-ink">{i + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="display block text-[26px]">
              {word.translit} <span className="text-ink-400">{word.script}</span>
            </span>
            <span className="mt-1 block font-mono text-[11px] tracking-[0.14em] text-[var(--muted)] uppercase">{word.lang}</span>
            {english && (
              <span className="mt-1 block font-text text-sm text-ink-400">
                English “{english.word}” · {english.count}×
              </span>
            )}
            <span className="mt-1 block font-text text-sm text-ink-400">{short(word.meaning)}</span>
          </span>
          <Icon name="forward" className="h-5 w-5 text-ink-500 transition-transform group-hover:translate-x-0.5 group-hover:text-accent-ink" />
        </button>
      ))}
      <button onClick={onSearchVerses} className="card card-hover group flex w-full items-center gap-4 px-4 py-4 text-left pointer-coarse:min-h-11">
        <span className="kbd h-9 min-w-9 shrink-0 text-[15px] group-hover:border-accent group-hover:text-accent-ink">0</span>
        <span className="min-w-0 flex-1 font-text text-base text-ink-300">Search verses for “{query}” instead</span>
      </button>
    </section>
  );
}
