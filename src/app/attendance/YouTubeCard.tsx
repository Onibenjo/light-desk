"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "../Icon";
import Problem from "../Problem";
import { failureFrom, OFFLINE, unlockHref, type Failure } from "@/lib/apiError";
import type { YouTubeStatus } from "@/lib/attendanceView";

interface Props {
  status: YouTubeStatus;
  admin: boolean;
  /** The name that heads the engagement report; null means the branch's name. */
  heading: string | null;
  branch: string;
  now: number;
  /** Called after a save, so the page reloads the record. */
  onChange: () => void | Promise<void>;
}

/** Sent to the route as-is: the route's own sentence is the one the user reads. */
async function put(url: string, body: unknown): Promise<{ ok: true; body: Record<string, unknown> | null } | { ok: false; failure: Failure }> {
  let res: Response;
  try {
    res = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    return { ok: false, failure: OFFLINE };
  }
  if (!res.ok) return { ok: false, failure: await failureFrom(res) };
  return { ok: true, body: (await res.json().catch(() => null)) as Record<string, unknown> | null };
}

/**
 * Which YouTube channel the branch's live attendance is read from, and the name
 * that heads the engagement report. A church-PIN device only sees the channel.
 */
export default function YouTubeCard({ status, admin, heading, branch, now, onChange }: Props) {
  const pathname = usePathname();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [headingDraft, setHeadingDraft] = useState(heading ?? "");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Failure | null>(null);
  const [saved, setSaved] = useState("");

  if (!status.configured) {
    if (!admin) return null;
    return (
      <section className="card rise space-y-2 p-4">
        <p className="eyebrow">YouTube channel</p>
        <p className="max-w-prose text-sm text-[var(--muted)]">
          Lightdesk can count the people watching {branch}&apos;s YouTube live stream too. The server needs a key first: set <code className="font-mono">YOUTUBE_API_KEY</code> on the server to record YouTube.
        </p>
      </section>
    );
  }

  async function save(url: string, body: unknown, done: (b: Record<string, unknown> | null) => string, after?: () => void) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    setSaved("");
    try {
      const result = await put(url, body);
      if (!result.ok) {
        setNotice(result.failure);
        return;
      }
      after?.();
      setSaved(done(result.body));
      await onChange();
    } finally {
      setBusy(false);
    }
  }

  const channel = status.channel;
  const showField = admin && (channel === null || editing);
  const quota = status.quotaUntil !== null && status.quotaUntil > now;

  return (
    <section className="card rise space-y-3 p-4">
      <p className="eyebrow">YouTube channel</p>
      {channel !== null && !editing && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="min-w-0 text-[15px] wrap-anywhere">
            Reading <strong>{channel.title}</strong> for {branch}.
          </p>
          {admin && (
            <button
              onClick={() => {
                setDraft("");
                setNotice(null);
                setSaved("");
                setEditing(true);
              }}
              className="btn btn-sm"
            >
              Change
            </button>
          )}
        </div>
      )}
      {channel === null && !admin && (
        <p className="max-w-prose text-[15px] leading-relaxed text-ink-300">
          No YouTube channel is set for {branch} yet.{" "}
          <Link href={unlockHref(pathname)} className="link">
            Enter the admin PIN
          </Link>{" "}
          to set it.
        </p>
      )}
      {showField && (
        <>
          {channel === null && <p className="max-w-prose text-[15px] leading-relaxed text-ink-300">Enter {branch}&apos;s YouTube channel link or @handle. Whenever it is live, Lightdesk counts the people watching every five minutes.</p>}
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save(
                "/api/attendance/youtube-channel",
                { channel: draft },
                (b) => (b?.channel ? "Saved — recording starts by itself when the channel next goes live" : "Saved — no channel is set, so nothing more is recorded from YouTube"),
                () => setEditing(false),
              );
            }}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="YouTube channel link or handle"
              placeholder="e.g. @CitizensofLightChurch"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className="field min-w-0 flex-1 font-mono"
            />
            <button type="submit" disabled={busy || (channel === null && !draft.trim())} className="btn btn-primary shrink-0">
              {busy ? "Checking with YouTube…" : "Save"}
            </button>
            {editing && (
              <button type="button" onClick={() => setEditing(false)} disabled={busy} className="btn shrink-0">
                Cancel
              </button>
            )}
          </form>
          {editing && <p className="text-sm text-[var(--muted)]">Leave it empty and save to stop recording. Services already recorded stay.</p>}
        </>
      )}

      {quota && (
        <p className="flex items-start gap-2 rounded-lg border border-warn-line bg-warn-bg px-3 py-2 text-sm text-warn-fg">
          <Icon name="warn" className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 wrap-anywhere">YouTube&apos;s daily allowance is used up — counts resume after midnight Pacific time</span>
        </p>
      )}
      {status.error && (
        <p className="flex items-start gap-2 rounded-lg border border-warn-line bg-warn-bg px-3 py-2 text-sm text-warn-fg">
          <Icon name="warn" className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0 wrap-anywhere">YouTube couldn&apos;t be read: {status.error}. Lightdesk tries again every five minutes.</span>
        </p>
      )}

      {admin && (
        <form
          className="space-y-1.5 border-t border-ink-700 pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save("/api/attendance/report-heading", { heading: headingDraft }, (b) => (b?.heading ? `Saved — the engagement report is headed ${String(b.heading)}` : `Saved — the engagement report is headed ${branch}`));
          }}
        >
          <label htmlFor="report-heading" className="text-sm text-[var(--muted)]">
            Name on the engagement report
          </label>
          <div className="flex flex-wrap gap-2">
            <input id="report-heading" value={headingDraft} onChange={(e) => setHeadingDraft(e.target.value)} placeholder={branch} maxLength={60} className="field min-w-0 flex-1" />
            <button type="submit" disabled={busy} className="btn shrink-0">
              Save
            </button>
          </div>
        </form>
      )}

      {notice && <Problem failure={notice} lead="Not saved." next={pathname} newTab />}
      <p role="status" className="text-sm text-[var(--muted)] empty:hidden">
        {saved}
      </p>
    </section>
  );
}
