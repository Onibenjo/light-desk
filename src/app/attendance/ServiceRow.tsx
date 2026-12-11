import Link from "next/link";
import Icon from "../Icon";
import { formatClock, formatDay } from "@/lib/attendance";
import type { ServiceSummary } from "@/lib/attendanceView";

/** "5:24pm – 7:35pm", or "5:24pm – now" while it is on air. */
function span(s: ServiceSummary): string {
  return `${formatClock(s.startedAt)} – ${s.endedAt === null ? "now" : formatClock(s.endedAt)}`;
}

/** One number with its caption: beside it under the title on a phone, above it at the row's right edge from sm up. */
function Figure({ label, value }: { label: string; value: number | null }) {
  return (
    <span className="flex items-baseline gap-2 sm:flex-col sm:items-end sm:gap-0">
      <span className="eyebrow">{label}</span>
      <span className="font-mono text-[17px] leading-tight font-medium text-ink-50 tabular-nums sm:text-[19px]">{value ?? "–"}</span>
    </span>
  );
}

/** One service in the list at /attendance, tagged with the platform it was counted on. */
export default function ServiceRow({ s, index }: { s: ServiceSummary; index: number }) {
  return (
    <li style={{ "--i": index } as React.CSSProperties} className="rise">
      <Link href={`/attendance/${s.id}`} className="group flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-ink-800/60 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <span className="min-w-0">
          <span className="block text-[15px] leading-snug font-bold wrap-anywhere">
            {s.title}
            <span className="badge ml-2">{s.platform === "youtube" ? "YouTube" : "Mixlr"}</span>
            {s.endedAt === null && <span className="badge badge-accent ml-2">On air</span>}
          </span>
          <span className="mt-1 block text-sm wrap-anywhere text-[var(--muted)]">
            {formatDay(s.startedAt)} · {span(s)}
            {s.setlistName && <> · {s.setlistName}</>}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-5 sm:gap-4">
          <Figure label="Average" value={s.average} />
          <Figure label="Peak" value={s.peak} />
          <span aria-hidden="true" className="hidden text-[var(--muted)] transition-transform group-hover:translate-x-0.5 sm:block">
            <Icon name="forward" className="h-4 w-4" />
          </span>
        </span>
      </Link>
    </li>
  );
}
