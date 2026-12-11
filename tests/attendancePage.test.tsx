import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import EngagementActions from "../src/app/attendance/[id]/EngagementActions";
import ServiceRow from "../src/app/attendance/ServiceRow";
import YouTubeCard from "../src/app/attendance/YouTubeCard";
import FiguresForm, { draftsOf, syncDrafts } from "../src/app/attendance/[id]/FiguresForm";
import { parseCount, parseHours } from "../src/lib/typedFigures";
import type { ServiceSummary, YouTubeStatus } from "../src/lib/attendanceView";
import type { YouTubeFigures } from "../src/db/attendance";

const figures = (over: Partial<YouTubeFigures> = {}): YouTubeFigures => ({
  views: 1200,
  likes: 90,
  fetchedAt: 1_000,
  viewsTyped: null,
  likesTyped: null,
  watchHours: null,
  newSubscribers: null,
  ...over,
});

const buttons = (html: string) => [...html.matchAll(/<button[^>]*>/g)].map((m) => m[0]);
const disabled = (tag: string) => /\sdisabled(=|\s|>)/.test(tag);

describe("the engagement buttons", () => {
  const render = (f: YouTubeFigures | null, canSend = true) =>
    renderToStaticMarkup(<EngagementActions figures={f} canSend={canSend} busy={false} onCopy={() => {}} onSend={() => {}} />);

  it("are disabled until watch time and new subscribers are typed", () => {
    expect(buttons(render(figures())).every(disabled)).toBe(true);
    expect(buttons(render(figures({ watchHours: 654.2 }))).every(disabled)).toBe(true);
    expect(buttons(render(figures({ newSubscribers: 12 }))).every(disabled)).toBe(true);
  });

  it("are enabled once both are typed", () => {
    const tags = buttons(render(figures({ watchHours: 654.2, newSubscribers: 12 })));
    expect(tags).toHaveLength(2);
    expect(tags.some(disabled)).toBe(false);
  });

  it("leaves out Send to Telegram when no chat is connected", () => {
    expect(render(figures({ watchHours: 1, newSubscribers: 1 }), false)).not.toContain("Send engagement to Telegram");
  });
});

describe("a service row", () => {
  const summary = (platform: "mixlr" | "youtube"): ServiceSummary => ({
    id: 1, title: "Sunday Service", platform, startedAt: 0, endedAt: 1, readings: 2, average: 5, basis: "all", peak: 7, latest: null, setlistName: null,
  });
  it("is tagged YouTube for a YouTube service and Mixlr for a Mixlr one", () => {
    expect(renderToStaticMarkup(<ServiceRow s={summary("youtube")} index={0} />)).toContain(">YouTube<");
    expect(renderToStaticMarkup(<ServiceRow s={summary("mixlr")} index={0} />)).toContain(">Mixlr<");
  });
});

describe("the YouTube card", () => {
  const status = (over: Partial<YouTubeStatus> = {}): YouTubeStatus => ({ configured: true, channel: { id: "UC1", title: "Citizens of Light" }, error: null, quotaUntil: null, ...over });
  const render = (s: YouTubeStatus, now = 1_000) => renderToStaticMarkup(<YouTubeCard status={s} admin heading={null} branch="Ilorin" now={now} onChange={() => {}} />);

  it("shows the quota sentence while quotaUntil is in the future", () => {
    expect(render(status({ quotaUntil: 5_000 }))).toContain("YouTube&#x27;s daily allowance is used up — counts resume after midnight Pacific time");
  });
  it("does not once it has passed", () => {
    expect(render(status({ quotaUntil: 500 }))).not.toContain("daily allowance");
  });
  it("shows the saved channel's title and the error", () => {
    const html = render(status({ error: "boom" }));
    expect(html).toContain("Citizens of Light");
    expect(html).toContain("boom");
  });
  it("shows the setup sentence instead of the field without a key", () => {
    const html = render(status({ configured: false, channel: null }));
    expect(html).toContain("YOUTUBE_API_KEY");
    expect(html).not.toContain("<input");
  });
});

describe("typed figures", () => {
  it("accepts hours with one decimal and an empty entry as clear", () => {
    expect(parseHours("654.2")).toEqual({ ok: true, value: 654.2 });
    expect(parseHours(" 3 ")).toEqual({ ok: true, value: 3 });
    expect(parseHours("")).toEqual({ ok: true, value: null });
  });
  it("refuses a second decimal, a comma, a minus and words with the route's sentence", () => {
    for (const t of ["1.25", "1,5", "-1", "abc", ".5", "1e3"]) expect(parseHours(t)).toEqual({ ok: false, error: "Watch time is hours, like 654.2" });
  });
  it("accepts whole counts and refuses the rest", () => {
    expect(parseCount("12")).toEqual({ ok: true, value: 12 });
    expect(parseCount("")).toEqual({ ok: true, value: null });
    for (const t of ["1.5", "-2", "x", "1,000"]) expect(parseCount(t)).toEqual({ ok: false, error: "Enter a whole number" });
  });
});

describe("the figures form under a background refresh", () => {
  it("keeps what was typed when only views, likes and the read time change", () => {
    const before = figures({ views: 1200, likes: 90, fetchedAt: 1_000 });
    const after = figures({ views: 1500, likes: 97, fetchedAt: 61_000 });
    const was = draftsOf(before, null, null);
    const typed = { ...was, hours: "654.2" };
    // The refresh leaves the saved typed values alone, so the form's base is unchanged and nothing is reset.
    expect(draftsOf(after, null, null)).toEqual(was);
    expect(syncDrafts(typed, was, draftsOf(after, null, null)).hours).toBe("654.2");
  });

  it("keeps an edited field when a saved value changes underneath, and updates an untouched one", () => {
    const was = draftsOf(figures(), null, null);
    const now = draftsOf(figures({ watchHours: 10, newSubscribers: 4 }), "Pastor A", null);
    const merged = syncDrafts({ ...was, hours: "654.2" }, was, now);
    expect(merged.hours).toBe("654.2");
    expect(merged.subs).toBe("4");
    expect(merged.who).toBe("Pastor A");
  });

  it("shows each hint as visible text linked to its field", () => {
    const html = renderToStaticMarkup(<FiguresForm figures={figures()} preacher={null} downtime={null} busy={false} onSave={async () => true} />);
    expect(html).toContain('id="watch-hours-hint"');
    expect(html).toContain('aria-describedby="watch-hours-hint"');
    expect(html).toContain("YouTube says 1200");
  });
});
