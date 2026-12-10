import type { Word } from "@/lib/wordTypes";
import { wordHeader } from "@/lib/wordFormat";
import Icon from "./Icon";
import { PostPreview } from "./PostPreview";

/**
 * A Greek or Hebrew word as it will read in the Mixlr chat, with the buttons
 * that copy it. The KJV line is for the operator's eyes and is never copied.
 */
export function WordCard({
  word,
  parts,
  reference,
  copiedPart,
  onCopyPart,
  onCopyWordOnly,
}: {
  word: Word;
  parts: string[];
  reference?: string;
  copiedPart: number | null;
  onCopyPart: (i: number) => void;
  onCopyWordOnly: () => void;
}) {
  const header = wordHeader(word, reference);
  const many = parts.length > 1;
  return (
    <section aria-label={`${word.translit} (${word.id})`} className="rise card overflow-hidden rounded-[1.25rem]">
      {parts.map((text, i) => (
        <div key={i} className={i > 0 ? "border-t border-ink-700/70" : undefined}>
          <PostPreview text={text} header={header}>
            <div className="flex flex-wrap items-center gap-2">
              {many ? (
                <button onClick={() => onCopyPart(i)} aria-current={copiedPart === i ? "true" : undefined} className={copiedPart === i ? "btn btn-primary" : "btn"}>
                  <Icon name="copy" className="h-4 w-4" />
                  Copy part {i + 1}
                </button>
              ) : (
                <button onClick={() => onCopyPart(0)} className="btn btn-primary">
                  <Icon name="copy" className="h-4 w-4" />
                  Copy again <span className="kbd ml-0.5 hidden pointer-fine:inline-flex">↵</span>
                </button>
              )}
              {i === 0 && (
                <button onClick={onCopyWordOnly} className="btn">
                  Copy word only <span className="kbd ml-0.5 hidden pointer-fine:inline-flex">-</span>
                </button>
              )}
            </div>
          </PostPreview>
          {i === 0 && word.kjv && <p className="-mt-3 px-5 pb-6 font-text text-sm text-[var(--muted)] sm:px-7">KJV translates it: {word.kjv}</p>}
        </div>
      ))}
    </section>
  );
}
