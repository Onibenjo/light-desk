/**
 * A part as it will read in the Mixlr chat: the reference and translation lines
 * set as its header, the verses at reading size. Styling only — the string is
 * the one on the clipboard, and anything not starting with the header is shown
 * whole rather than guessed at. A verse's header is two lines, set as above.
 * With `asWritten` (a word's: up to three lines) the lines after the first keep
 * their letters as they are posted, each on its own line, rather than the
 * verse's small capitals, which would turn "dox'-ah" into "DOX'-AH".
 */
export function PostPreview({ text, header, asWritten = false, children }: { text: string; header: string; asWritten?: boolean; children?: React.ReactNode }) {
  const hasHeader = text.startsWith(header + "\n");
  const [reference, ...rest] = header.split("\n");
  const body = hasHeader ? text.slice(header.length + 1) : text;
  const lines = body.split("\n");
  return (
    <div className="px-5 pt-5 pb-7 sm:px-7 sm:pt-6 sm:pb-8">
      {hasHeader && (
        <p className="mb-5">
          <span className="display block text-[40px] sm:text-[56px]">{reference}</span>
          {asWritten ? (
            <span className="mt-3 block font-mono text-[13px] leading-relaxed text-[var(--muted)]">
              {rest.map((line, i) => (
                <span key={i} className="block">
                  {line}
                </span>
              ))}
            </span>
          ) : (
            <span className="mt-3 flex items-center gap-2.5 font-mono text-[11px] tracking-[0.14em] text-[var(--muted)] uppercase">
              <span aria-hidden="true" className="h-px w-6 bg-ink-500" />
              {rest[0]}
            </span>
          )}
        </p>
      )}
      {/* The actions come before the text, so on a phone Copy again and Next
          verse are on screen without scrolling past a long passage. */}
      {children}
      {/* Each verse's number is set apart so the eye can find verse 29 in a
          long passage. Display only: the characters are the clipboard's. */}
      <pre className="mt-6 wrap-anywhere whitespace-pre-wrap font-text text-lg leading-[1.7] text-ink-100 sm:text-[20px]">
        {lines.map((line, i) => {
          const m = /^(\d+)\./.exec(line);
          return (
            <span key={i}>
              {i > 0 && "\n"}
              {m ? (
                <>
                  <span className="font-mono text-[0.78em] font-semibold text-[var(--muted)] tabular-nums">{m[1]}.</span>
                  {line.slice(m[0].length)}
                </>
              ) : (
                line
              )}
            </span>
          );
        })}
      </pre>
    </div>
  );
}
