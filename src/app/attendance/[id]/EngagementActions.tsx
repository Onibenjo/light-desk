import Icon from "../../Icon";
import type { YouTubeFigures } from "@/db/attendance";
import { engagementReady } from "@/lib/attendanceReports";

/** The two engagement buttons: they stay disabled until watch time, subscribers, views and likes are all known. */
export default function EngagementActions({ figures, canSend, busy, onCopy, onSend }: { figures: YouTubeFigures | null; canSend: boolean; busy: boolean; onCopy: () => void; onSend: () => void }) {
  const ready = engagementReady(figures);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button onClick={onCopy} disabled={!ready || busy} className="btn">
        <Icon name="copy" className="h-4 w-4" />
        Copy engagement report
      </button>
      {canSend && (
        <button onClick={onSend} disabled={!ready || busy} className="btn">
          <Icon name="send" className="h-4 w-4" />
          Send engagement to Telegram
        </button>
      )}
      {!ready && <p className="text-sm text-[var(--muted)]">Type the watch time and new subscribers to unlock these.</p>}
    </div>
  );
}
