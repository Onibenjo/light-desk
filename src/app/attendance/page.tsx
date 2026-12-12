"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "../Icon";
import PageShell from "../PageShell";
import ServiceRow from "./ServiceRow";
import TelegramCard from "./TelegramCard";
import YouTubeCard from "./YouTubeCard";
import Problem from "../Problem";
import { failureFrom, getJson, OFFLINE, unlockHref, type Failure } from "@/lib/apiError";
import { formatClock, listenersLabel, STALE_MS } from "@/lib/attendance";
import { isAttendanceList, type AttendanceList } from "@/lib/attendanceView";
import { channelUrl } from "@/lib/mixlr";

type PageState = { kind: "loading" } | { kind: "loaded"; data: AttendanceList } | { kind: "failed"; failure: Failure };

/** While a service is on air the page asks again this often, so "listening now" keeps up with the readings. */
const REFRESH_MS = 60_000;

/**
 * The branch's attendance record: every service its Mixlr channel has
 * broadcast since the channel was set, with the average and peak number of
 * listeners. The readings are taken by the server on its own; this page only
 * shows them, so it works the same from the church laptop or a phone at home.
 */
export default function AttendancePage() {
  const pathname = usePathname();
  const [state, setState] = useState<PageState>({ kind: "loading" });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Failure | null>(null);
  const [saved, setSaved] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const result = await getJson("/api/attendance", isAttendanceList);
    setNow(Date.now());
    // A refresh that fails keeps the numbers already on screen: a dropped connection mid-service must not blank the page.
    setState((prev) => (result.ok ? { kind: "loaded", data: result.data } : prev.kind === "loaded" ? prev : { kind: "failed", failure: result.failure }));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading the record on mount is the effect's whole job
    void load();
  }, [load]);

  const data = state.kind === "loaded" ? state.data : null;
  const live = data?.services.find((s) => s.endedAt === null) ?? null;

  // Kept fresh whenever a channel is set, not only while something is on air: a page opened at 5:20 has to
  // show the service going live at 5:24 without anyone reloading it.
  const watching = data !== null && (data.channel !== null || data.youtube.channel !== null || live !== null);
  useEffect(() => {
    if (!watching) return;
    const id = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(id);
  }, [watching, load]);

  async function saveChannel() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    setSaved("");
    try {
      let res: Response;
      try {
        res = await fetch("/api/attendance/channel", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channel: draft }) });
      } catch {
        setNotice(OFFLINE);
        return;
      }
      if (!res.ok) {
        setNotice(await failureFrom(res));
        return;
      }
      const body = (await res.json().catch(() => null)) as { channel?: string | null; live?: boolean; listeners?: number | null } | null;
      setEditing(false);
      if (!body?.channel) setSaved("Saved — no channel is set, so nothing more is recorded");
      else if (body.live) setSaved(`Saved — the channel is live now${typeof body.listeners === "number" ? ` with ${listenersLabel(body.listeners)}` : ""}. The first reading is taken within a minute`);
      else setSaved("Saved — recording starts by itself when the channel next goes live");
      await load();
    } finally {
      setBusy(false);
    }
  }

  // Setting the channel needs the admin PIN; a church-PIN device is told so rather than offered a form it can't save.
  const showField = data !== null && data.admin && (data.channel === null || editing);
  const stale = live?.latest ? now - live.latest.at > STALE_MS : false;

  return (
    <PageShell title="Attendance" purpose="How many people listened on Mixlr and watched on YouTube at each service, read every minute while it is live (YouTube every five) and reported as the peak of each half hour.">
      {state.kind === "loading" && <p className="text-sm text-[var(--muted)]">Loading the attendance record…</p>}
      {state.kind === "failed" && <Problem failure={state.failure} lead="Couldn't load the attendance record." onRetry={() => void load()} next={pathname} newTab={false} pin="church" />}

      {data && (
        <>
          <section className="card rise space-y-3 p-4">
            <p className="eyebrow">Mixlr channel</p>
            {data.channel !== null && !editing && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <p className="min-w-0 text-[15px] wrap-anywhere">
                  Reading{" "}
                  <a href={channelUrl(data.channel)} target="_blank" rel="noopener noreferrer" className="link">
                    {data.channel}.mixlr.com
                  </a>{" "}
                  for {data.branch}.
                </p>
                {data.admin && (
                  <button
                    onClick={() => {
                      setDraft(data.channel ?? "");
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
            {data.channel === null && !data.admin && (
              <p className="max-w-prose text-[15px] leading-relaxed text-ink-300">
                No Mixlr channel is set for {data.branch} yet, so nothing is being recorded.{" "}
                <Link href={unlockHref(pathname)} className="link">
                  Enter the admin PIN
                </Link>{" "}
                to set it.
              </p>
            )}
            {showField && (
              <>
                {data.channel === null && (
                  <p className="max-w-prose text-[15px] leading-relaxed text-ink-300">
                    Enter the address of {data.branch}&apos;s Mixlr channel. From then on, whenever the channel is live, Lightdesk reads the number of listeners every minute and keeps it here. Nobody has to have this page open.
                  </p>
                )}
                <form
                  className="flex flex-wrap gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveChannel();
                  }}
                >
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    aria-label="Mixlr channel address"
                    placeholder="e.g. clc-ilorin.mixlr.com"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    className="field min-w-0 flex-1 font-mono"
                  />
                  <button type="submit" disabled={busy || (data.channel === null && !draft.trim())} className="btn btn-primary shrink-0">
                    {busy ? "Checking with Mixlr…" : "Save"}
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
            {notice && <Problem failure={notice} lead="Not saved." next={pathname} newTab />}
            <p role="status" className="text-sm text-[var(--muted)] empty:hidden">
              {saved}
            </p>
          </section>

          <YouTubeCard status={data.youtube} admin={data.admin} heading={data.reportHeading} branch={data.branch} now={now} onChange={load} />

          {(data.channel !== null || data.youtube.channel !== null) && <TelegramCard status={data.telegram} admin={data.admin} branch={data.branch} />}

          {live && (
            <section className="card rise border-ink-600 p-4">
              <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                <div className="min-w-0">
                  <p className="eyebrow flex items-center gap-2">
                    <span aria-hidden="true" className="tally tally-live" />
                    On air now
                  </p>
                  <Link href={`/attendance/${live.id}`} className="link mt-2 block text-[17px] leading-snug font-semibold wrap-anywhere">
                    {live.title}
                  </Link>
                  <p className="mt-1 text-sm text-[var(--muted)]">Since {formatClock(live.startedAt)}</p>
                </div>
                {live.latest ? (
                  <p className="sm:text-right">
                    <span className="display block text-[44px] tabular-nums">{live.latest.listeners}</span>
                    <span className="text-sm text-[var(--muted)]">listening at {formatClock(live.latest.at)}</span>
                  </p>
                ) : (
                  <p className="text-sm text-[var(--muted)]">First reading within a minute</p>
                )}
              </div>
              {stale && live.latest && (
                <p className="mt-3 flex items-start gap-2 rounded-lg border border-warn-line bg-warn-bg px-3 py-2 text-sm text-warn-fg">
                  <Icon name="warn" className="mt-0.5 h-4 w-4 shrink-0" />
                  No reading since {formatClock(live.latest.at)} — Lightdesk can&apos;t reach {live.platform === "youtube" ? "YouTube" : "Mixlr"}, or the service has just ended.
                </p>
              )}
            </section>
          )}

          <section className="card rise overflow-hidden">
            <div className="border-b border-ink-700 px-4 py-2 text-sm text-[var(--muted)]">
              {data.services.length} {data.services.length === 1 ? "service" : "services"} · newest first
            </div>
            {data.services.length === 0 && (
              <p className="px-4 py-8 text-center text-sm text-[var(--muted)]">
                {data.channel === null && data.youtube.channel === null ? "No services recorded yet. Set the Mixlr channel above to start." : "No services recorded yet. The first appears here when the channel next goes live."}
              </p>
            )}
            <ul className="divide-y divide-ink-700">
              {data.services.map((s, i) => (
                <ServiceRow key={s.id} s={s} index={i} />
              ))}
            </ul>
          </section>
        </>
      )}
    </PageShell>
  );
}
