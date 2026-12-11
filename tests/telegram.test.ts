// The Telegram reports and the Mixlr title offered to a service order. The
// pure parts are tested directly; posting is tested against a real temporary
// database with a fake bot, because "posted once, even with two pollers" lives
// in SQL (the claim), and a mock would prove nothing.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { MixlrSnapshot } from "../src/lib/mixlr";
import type { Bot } from "../src/lib/attendanceTelegram";
import { codesIn, newLinkCode, reportMessage } from "../src/lib/telegram";
import { eventName } from "../src/lib/mixlr";
import { fitName, MAX_NAME } from "../src/lib/setlistEdit";
import { attendanceReport, formatClock, formatDay } from "../src/lib/attendance";

const MIN = 60_000;
const at = (hhmm: string, day = "2026-11-11") => Date.parse(`${day}T${hhmm}:00.000Z`);
const liveDoc = () => JSON.parse(readFileSync(join(__dirname, "fixtures", "mixlr-channel-live.json"), "utf8"));

describe("report times in a set time zone", () => {
  it("writes Lagos time on a UTC server", () => {
    expect(formatClock(at("17:00"), "Africa/Lagos")).toBe("6:00pm");
    expect(formatClock(at("23:30"), "Africa/Lagos")).toBe("12:30am");
    expect(formatDay(at("23:30"), "Africa/Lagos")).toBe("Thu 12 Nov 2026");
  });

  it("uses the zone for every time in the report", () => {
    const text = attendanceReport({
      title: "Midweek Service",
      branch: "CLC Ilorin",
      startedAt: at("16:24"),
      marks: [{ at: at("17:00"), listeners: 40 }],
      summary: { average: 40, basis: "half-hour", peak: { at: at("17:05"), listeners: 44 } },
      timeZone: "Africa/Lagos",
    });
    expect(text).toContain("HIGHEST STATS\n5:30 PM - 6:00 PM = 40");
  });
});

describe("reportMessage", () => {
  it("puts the WhatsApp text in a code block, escaped, so a tap copies it with its asterisks", () => {
    const html = reportMessage("CLC <Ilorin>", "*Faith & Works*\n6:00pm — 40");
    expect(html).toContain("<b>CLC &lt;Ilorin&gt; · Mixlr attendance</b>");
    expect(html).toContain("<pre>*Faith &amp; Works*\n6:00pm — 40</pre>");
    expect(html).toContain("Tap the report to copy it");
  });

  it("carries a note instead of the copy hint when given one", () => {
    expect(reportMessage("CLC Ilorin", "x", "On air again")).toMatch(/<i>On air again<\/i>$/);
  });
});

describe("link codes", () => {
  it("are eight characters with no look-alikes", () => {
    const code = newLinkCode();
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
  });

  it("are found as /start CODE, /start@bot CODE, or the code on its own, in any case", () => {
    const msg = (text: string, chat: Record<string, unknown>) => ({ update_id: 1, message: { text, chat } });
    const found = codesIn([
      msg("/start ABCD2345", { id: 11, type: "private", first_name: "Ada", last_name: "Obi" }),
      msg("/start@LightdeskBot WXYZ6789", { id: -100200, type: "supergroup", title: "Media team" }),
      msg("  qrst7890 ", { id: 12, type: "private", username: "tunde" }),
      msg("Good evening everyone", { id: -100200, title: "Media team" }),
      { update_id: 5, edited_message: { text: "ABCD2345", chat: { id: 1 } } },
      "nonsense",
    ]);
    expect(found).toEqual([
      { code: "ABCD2345", chatId: "11", chatTitle: "Ada Obi" },
      { code: "WXYZ6789", chatId: "-100200", chatTitle: "Media team" },
      { code: "QRST7890", chatId: "12", chatTitle: "@tunde" },
    ]);
  });
});

describe("the Mixlr title for a service order", () => {
  it("is the event on air now", () => {
    expect(eventName(liveDoc(), at("17:00"))).toMatchObject({ title: "Prayers; The Handle of the Supernatural || Midweek Service || 11th November, 2026", live: true });
  });

  it("is the next scheduled event when off air, ignoring ones long past", () => {
    const doc = liveDoc();
    doc.data.attributes.live = false;
    doc.data.relationships.current_broadcast = { data: null };
    doc.data.relationships.live_event = { data: null };
    for (const i of doc.included) {
      if (i.id === "5145329") i.attributes.starts_at = "2026-07-01T16:30:00.000Z"; // Mixlr still lists it in November
      if (i.id === "5433702") {
        i.attributes.title = "Sunday Service || 15th November, 2026";
        i.attributes.starts_at = "2026-11-15T08:00:00.000Z";
      }
    }
    expect(eventName(doc, at("10:00", "2026-11-12"))).toEqual({ title: "Sunday Service || 15th November, 2026", live: false, startsAt: Date.parse("2026-11-15T08:00:00.000Z") });
    // More than a week ahead is not "next": nothing is offered.
    expect(eventName(doc, at("10:00", "2026-11-01"))).toBeNull();
  });

  it("is nothing for a document it cannot read", () => {
    expect(eventName(null, 0)).toBeNull();
    expect(eventName({ data: {} }, 0)).toBeNull();
  });

  it("is cut at a word to fit a service order name", () => {
    expect(fitName("  Sunday   Service  ")).toBe("Sunday Service");
    // Ilorin's real titles fit whole.
    expect(fitName("Prayers; The Handle of the Supernatural || Midweek Service || 11th November, 2026")).toBe("Prayers; The Handle of the Supernatural || Midweek Service || 11th November, 2026");
    const long = "Prayers; The Handle of the Supernatural, Part Two || Midweek Service with the Choir and the Youth Fellowship || 11th November, 2026";
    const fitted = fitName(long);
    expect(fitted.length).toBeLessThanOrEqual(MAX_NAME);
    expect(fitted).toMatch(/^Prayers; The Handle of the Supernatural, Part Two \|\| Midweek Service with the Choir and the Youth Fellowship \|\| 11th…$/);
  });
});

// ---------------------------------------------------------------------------
// Posting, against a real database.
// ---------------------------------------------------------------------------

type GlobalWithClient = { __ldClient?: { close?: () => unknown } };

let dir: string;
let attendance: typeof import("../src/db/attendance");
let telegramDb: typeof import("../src/db/telegram");
let delivery: typeof import("../src/lib/attendanceTelegram");
let poll: typeof import("../src/lib/attendancePoll");

function live(listeners: number, uid = "uid-1"): MixlrSnapshot {
  return {
    live: true,
    broadcast: { uid, title: "Midweek Service", listeners, startedAt: at("16:24") },
    event: { id: "5433702", title: "Midweek Service", startsAt: at("16:30"), endsAt: at("18:30") },
  };
}
const OFF: MixlrSnapshot = { live: false, broadcast: null, event: null };

/** A bot that records what it was asked to do. `fail` makes the next calls fail with that description. */
function fakeBot() {
  const calls: { kind: "send" | "edit"; chatId: string; html: string; messageId?: number }[] = [];
  let next = 100;
  const state = { fail: null as string | null };
  const bot: Bot = {
    send: async (chatId, html) => {
      if (state.fail) return { ok: false, status: 403, description: state.fail };
      calls.push({ kind: "send", chatId, html });
      return { ok: true, result: next++ };
    },
    edit: async (chatId, messageId, html) => {
      if (state.fail) return { ok: false, status: 400, description: state.fail };
      calls.push({ kind: "edit", chatId, html, messageId });
      return { ok: true, result: true };
    },
  };
  return { bot, calls, state };
}

/** Branch 1 connected to chat -100 at `linkedAt`. */
async function connect(linkedAt: number) {
  await telegramDb.startLink(1, "ABCD2345", linkedAt);
  await telegramDb.applyCodes([{ code: "ABCD2345", chatId: "-100", chatTitle: "Media team" }], linkedAt);
}

/** The midweek service, 16:25 to 16:35, then off air at 16:40. */
async function service() {
  await attendance.recordSnapshot(1, live(37), at("16:25"));
  await attendance.recordSnapshot(1, live(41), at("16:30"));
  await attendance.recordSnapshot(1, live(39), at("16:35"));
  await attendance.recordSnapshot(1, OFF, at("16:40"));
}

describe("posting reports", () => {
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "lightdesk-telegram-"));
    process.env.TURSO_DATABASE_URL = `file:${join(dir, "test.db")}`;
    process.env.TELEGRAM_BOT_TOKEN = "123:test-token";
    delete process.env.TURSO_AUTH_TOKEN;
    delete process.env.ATTENDANCE_TIMEZONE;
    delete (globalThis as GlobalWithClient).__ldClient;
    vi.resetModules();
    const { ensureSchema } = await import("../src/db");
    attendance = await import("../src/db/attendance");
    telegramDb = await import("../src/db/telegram");
    delivery = await import("../src/lib/attendanceTelegram");
    poll = await import("../src/lib/attendancePoll");
    await ensureSchema();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.TELEGRAM_BOT_TOKEN;
    (globalThis as GlobalWithClient).__ldClient?.close?.();
    delete (globalThis as GlobalWithClient).__ldClient;
    rmSync(dir, { recursive: true, force: true });
  });

  it("posts an ended service's report once, in Lagos time", async () => {
    await connect(at("12:00"));
    await service();
    const { bot, calls } = fakeBot();
    const [first] = await delivery.deliverReports(at("16:40"), bot);
    const [second] = await delivery.deliverReports(at("16:45"), bot);
    expect(first.posted).toHaveLength(1);
    expect(second).toMatchObject({ updates: [], posted: [], edited: [] });
    expect(calls).toHaveLength(1);
    expect(calls[0].chatId).toBe("-100");
    expect(calls[0].html).toContain("<pre>Midweek Service\nWed 11 Nov 2026 · CLC Ilorin\n");
    expect(calls[0].html).toContain("HIGHEST STATS\n5:30 PM = 41");
  });

  it("posts the report so far at each half hour while the service is live, then the full one", async () => {
    await connect(at("12:00"));
    const { bot, calls } = fakeBot();
    const clock = (m: number) => at(`${String(16 + Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
    // Live from 16:25 to 17:35, read every five minutes; the marks are 17:00 and 17:30.
    for (let m = 25; m <= 95; m += 5) {
      await attendance.recordSnapshot(1, live(30 + m / 5), clock(m));
      await delivery.deliverReports(clock(m), bot);
    }
    expect(calls.map((c) => c.kind)).toEqual(["send", "send"]);
    expect(calls[0].html).toContain("Wed 11 Nov 2026 · CLC Ilorin\nMixlr Stats\n5:30 PM - 6:00 PM = 42");
    expect(calls[0].html).toContain(delivery.SO_FAR);
    expect(calls[1].html).toContain("6:00 PM - 6:30 PM = 48");
    expect(calls[1].html).not.toContain("= 42");
    expect(calls[1].html).not.toContain("7:00 PM");

    await attendance.recordSnapshot(1, OFF, clock(100));
    await delivery.deliverReports(clock(100), bot);
    await delivery.deliverReports(clock(105), bot);
    expect(calls).toHaveLength(3);
    expect(calls[2].html).toContain("Tap the report to copy it");
  });

  it("tries a half-hour update again next round when it couldn't be posted", async () => {
    await connect(at("12:00"));
    const { bot, calls, state } = fakeBot();
    for (const t of ["16:25", "16:30", "16:35", "16:40", "16:45", "16:50", "16:55", "17:00"]) await attendance.recordSnapshot(1, live(40), at(t));
    state.fail = "Forbidden: bot was kicked from the group chat";
    const [failed] = await delivery.deliverReports(at("17:00"), bot);
    expect(failed.error).toMatch(/kicked/);
    state.fail = null;
    await Promise.all([delivery.deliverReports(at("17:01"), bot), delivery.deliverReports(at("17:01"), bot)]);
    expect(calls).toHaveLength(1);
  });

  it("posts nothing for a service still on air, or one with no readings", async () => {
    await connect(at("12:00"));
    await attendance.recordSnapshot(1, live(37), at("16:25"));
    const { bot, calls } = fakeBot();
    await delivery.deliverReports(at("16:30"), bot);
    expect(calls).toHaveLength(0);

    await attendance.recordSnapshot(1, OFF, at("16:30"));
    await attendance.deleteService(1, (await attendance.listServices(1))[0].service.id);
    await attendance.recordSnapshot(1, { ...live(0, "uid-2"), broadcast: { ...live(0, "uid-2").broadcast!, listeners: null } }, at("19:00"));
    await attendance.recordSnapshot(1, OFF, at("19:05"));
    await delivery.deliverReports(at("19:05"), bot);
    expect(calls).toHaveLength(0);
  });

  it("does not post services that ended before Telegram was connected", async () => {
    await service();
    await connect(at("17:00"));
    const { bot, calls } = fakeBot();
    await delivery.deliverReports(at("17:05"), bot);
    expect(calls).toHaveLength(0);
  });

  it("posts once when two pollers deliver at the same moment", async () => {
    await connect(at("12:00"));
    await service();
    const { bot, calls } = fakeBot();
    await Promise.all([delivery.deliverReports(at("16:40"), bot), delivery.deliverReports(at("16:40"), bot)]);
    expect(calls.filter((c) => c.kind === "send")).toHaveLength(1);
  });

  it("shows a failed post on the page and tries again next round", async () => {
    await connect(at("12:00"));
    await service();
    const { bot, calls, state } = fakeBot();
    state.fail = "Forbidden: bot was kicked from the supergroup chat";
    const [failed] = await delivery.deliverReports(at("16:40"), bot);
    expect(failed.error).toBe(state.fail);
    expect((await telegramDb.getTelegramLink(1)).error).toBe(state.fail);

    state.fail = null;
    await delivery.deliverReports(at("16:45"), bot);
    expect(calls).toHaveLength(1);
    expect((await telegramDb.getTelegramLink(1)).error).toBeNull();
  });

  it("edits the posted report when the service comes back on air, and again when it ends", async () => {
    await connect(at("12:00"));
    await service();
    const { bot, calls } = fakeBot();
    await delivery.deliverReports(at("16:40"), bot);

    // The encoder dropped; the same event is back.
    await attendance.recordSnapshot(1, live(45, "uid-2"), at("16:50"));
    await delivery.deliverReports(at("16:50"), bot);
    expect(calls[1]).toMatchObject({ kind: "edit", messageId: 100 });
    expect(calls[1].html).toContain(delivery.BACK_ON_AIR);

    await attendance.recordSnapshot(1, OFF, at("16:55"));
    await delivery.deliverReports(at("16:55"), bot);
    expect(calls[2]).toMatchObject({ kind: "edit", messageId: 100 });
    expect(calls[2].html).not.toContain(delivery.BACK_ON_AIR);
    expect(calls[2].html).toContain("HIGHEST STATS\n5:50 PM = 45");

    // Nothing changed since: no edit.
    await delivery.deliverReports(at("17:00"), bot);
    expect(calls).toHaveLength(3);
  });

  it("is posted by the attendance round itself", async () => {
    await connect(at("12:00"));
    const { bot, calls } = fakeBot();
    const { setChannel } = attendance;
    await setChannel(1, "clc-ilorin");
    const look = (snapshot: MixlrSnapshot) => async () => ({ kind: "ok" as const, snapshot });
    await poll.pollAttendance(at("16:25"), look(live(37)), bot);
    await poll.pollAttendance(at("16:30"), look(live(41)), bot);
    expect(calls).toHaveLength(0);
    await poll.pollAttendance(at("16:35"), look(OFF), bot);
    expect(calls).toHaveLength(1);
  });

  it("does nothing without TELEGRAM_BOT_TOKEN", async () => {
    await connect(at("12:00"));
    await service();
    delete process.env.TELEGRAM_BOT_TOKEN;
    const { bot, calls } = fakeBot();
    expect(await delivery.deliverReports(at("16:40"), bot)).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("sends a report again by hand, and keeps that message up to date from then on", async () => {
    await connect(at("12:00"));
    await service();
    const { bot, calls } = fakeBot();
    await delivery.deliverReports(at("16:40"), bot);
    const id = (await attendance.listServices(1))[0].service.id;
    const sent = await delivery.sendReportNow(1, "CLC Ilorin", "-100", id, at("16:45"), bot);
    expect(sent).toEqual({ ok: true, result: 101 });
    await attendance.recordSnapshot(1, live(50, "uid-2"), at("16:50"));
    await delivery.deliverReports(at("16:50"), bot);
    expect(calls[2]).toMatchObject({ kind: "edit", messageId: 101 });
    expect(await delivery.sendReportNow(1, "CLC Ilorin", "-100", 9999, at("16:50"), bot)).toBe("gone");
  });

  describe("with YouTube", () => {
    const video = (viewers: number, change: Record<string, unknown> = {}) => ({ id: "vid1", title: "Midweek Service", live: true, startedAt: at("16:24"), viewers, views: 10, likes: 1, ...change });

    async function sameSetlist() {
      const setlists = await import("../src/db/setlists");
      const order = await setlists.createSetlist(1, "Midweek 11 Nov");
      await setlists.updateSetlist(1, order.id, { active: true });
    }

    it("posts one message for the group once the later platform has ended, and nothing more", async () => {
      await connect(at("12:00"));
      await sameSetlist();
      await service(); // Mixlr ends 16:35
      await attendance.recordYouTube(1, [video(120)], at("16:25"));
      await attendance.recordYouTube(1, [video(130)], at("16:35"));
      await attendance.recordYouTube(1, [video(140)], at("16:45"));
      const { bot, calls } = fakeBot();
      const [mid] = await delivery.deliverReports(at("16:40"), bot);
      expect(mid.posted).toEqual([]);
      await attendance.recordYouTube(1, [], at("16:50"));
      const [end] = await delivery.deliverReports(at("16:50"), bot);
      expect(end.posted).toHaveLength(1);
      const [later] = await delivery.deliverReports(at("16:55"), bot);
      expect(later).toMatchObject({ updates: [], posted: [], edited: [] });
      const sent = calls.filter((c) => c.kind === "send" && !c.html.includes(delivery.SO_FAR));
      expect(sent).toHaveLength(1);
      expect(sent[0].html).toContain("Mixlr and YouTube attendance");
      expect(sent[0].html).toContain("MIXLR ALL STATS");
      expect(sent[0].html).toContain("YOUTUBE ALL STATS");
    });

    it("posts one live update for both platforms at a half hour, once", async () => {
      await connect(at("12:00"));
      await sameSetlist();
      for (let m = 25; m <= 65; m += 5) {
        const t = at(`${String(16 + Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
        await attendance.recordSnapshot(1, live(30 + m / 5), t);
        await attendance.recordYouTube(1, [video(100 + m)], t);
      }
      const { bot, calls } = fakeBot();
      const [first] = await delivery.deliverReports(at("17:05"), bot);
      const [again] = await delivery.deliverReports(at("17:05"), bot);
      expect(first.updates).toHaveLength(1);
      expect(again.updates).toEqual([]);
      expect(calls).toHaveLength(1);
      expect(calls[0].html).toContain("Mixlr Stats");
      expect(calls[0].html).toContain("YouTube Stats");
    });

    describe("a YouTube member that is no longer being looked at", () => {
      it("does not hold the report back past half an hour, and posts it with the back-on-air note", async () => {
        await connect(at("12:00"));
        await sameSetlist();
        await service(); // Mixlr ends 16:35
        await attendance.recordYouTube(1, [video(120)], at("16:25"));
        await attendance.recordYouTube(1, [video(130)], at("16:55"));
        const { bot, calls } = fakeBot();
        const [soon] = await delivery.deliverReports(at("17:20"), bot);
        expect(soon.posted).toEqual([]);
        const [due] = await delivery.deliverReports(at("17:30"), bot);
        expect(due.posted).toHaveLength(1);
        const sent = calls.filter((c) => c.kind === "send" && !c.html.includes(delivery.SO_FAR));
        expect(sent).toHaveLength(1);
        expect(sent[0].html).toContain(delivery.BACK_ON_AIR);
        expect(sent[0].html).toContain("YOUTUBE ALL STATS");
        // It comes back and ends: the posted message loses the note.
        await attendance.recordYouTube(1, [], at("17:35"));
        await delivery.deliverReports(at("17:40"), bot);
        expect(calls.at(-1)).toMatchObject({ kind: "edit" });
        expect(calls.at(-1)!.html).not.toContain(delivery.BACK_ON_AIR);
      });

      it("posts when the stale one is the lead and the Mixlr service ended", async () => {
        await connect(at("12:00"));
        await sameSetlist();
        await attendance.recordYouTube(1, [video(120, { startedAt: at("16:20") })], at("16:25"));
        await service();
        const { bot } = fakeBot();
        expect((await delivery.deliverReports(at("16:50"), bot))[0].posted).toEqual([]);
        expect((await delivery.deliverReports(at("17:00"), bot))[0].posted).toHaveLength(1);
      });

      it("keeps holding the report while the video is seen every round", async () => {
        await connect(at("12:00"));
        await sameSetlist();
        await service();
        const { bot } = fakeBot();
        for (let m = 25; m <= 120; m += 5) {
          const t = at(`${String(16 + Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
          await attendance.recordYouTube(1, [video(100 + m)], t);
          const [out] = await delivery.deliverReports(t, bot);
          expect(out.posted).toEqual([]);
        }
        await attendance.recordYouTube(1, [], at("18:30"));
        expect((await delivery.deliverReports(at("18:30"), bot))[0].posted).toHaveLength(1);
      });
    });

    describe("a group whose report is out", () => {
      const later = (viewers: number) => video(viewers, { startedAt: at("16:30") });

      it("edits the lead's message when the partner goes live, with the note, then without it", async () => {
        await connect(at("12:00"));
        await sameSetlist();
        await service();
        const { bot, calls } = fakeBot();
        await delivery.deliverReports(at("16:40"), bot);
        // On air long enough that the 17:00 mark has a reading at or after it: an update would be due for an unposted group.
        for (let m = 30; m <= 65; m += 5) {
          await attendance.recordYouTube(1, [later(100 + m)], at(`${String(16 + Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`));
        }
        const [back] = await delivery.deliverReports(at("17:05"), bot);
        expect(back.updates).toEqual([]);
        expect(back.posted).toEqual([]);
        expect(calls.map((c) => c.kind)).toEqual(["send", "edit"]);
        expect(calls[1]).toMatchObject({ kind: "edit", messageId: 100 });
        expect(calls[1].html).toContain("YOUTUBE ALL STATS");
        expect(calls[1].html).toContain(delivery.BACK_ON_AIR);
        await attendance.recordYouTube(1, [], at("17:10"));
        await delivery.deliverReports(at("17:15"), bot);
        expect(calls.map((c) => c.kind)).toEqual(["send", "edit", "edit"]);
        expect(calls[2].html).not.toContain(delivery.BACK_ON_AIR);
        expect(calls[2].html).toContain("YOUTUBE ALL STATS");
      });

      it("keeps a solo-posted non-lead's message as the group's when an earlier service becomes the lead", async () => {
        await connect(at("12:00"));
        await service(); // Mixlr, no service order yet
        await attendance.recordYouTube(1, [later(120)], at("16:30"));
        await attendance.recordYouTube(1, [], at("16:50"));
        const { bot, calls } = fakeBot();
        const all = await attendance.listServices(1);
        const yt = all.find((e) => e.service.platform === "youtube")!.service.id;
        const mx = all.find((e) => e.service.platform === "mixlr")!.service.id;
        await delivery.sendReportNow(1, "CLC Ilorin", "-100", yt, at("16:50"), bot);
        await telegramDb.markEdited(yt, "x");
        const setlists = await import("../src/db/setlists");
        const order = await setlists.createSetlist(1, "Midweek 11 Nov");
        await attendance.linkSetlist(1, yt, order.id);
        await attendance.linkSetlist(1, mx, order.id);
        const [out] = await delivery.deliverReports(at("17:00"), bot);
        expect(out.posted).toEqual([]);
        expect(calls.map((c) => c.kind)).toEqual(["send", "edit"]);
        expect(calls[1].html).toContain("Mixlr and YouTube attendance");
        expect(calls[1].html).toContain("MIXLR ALL STATS");
      });

      it("posts a group once, on the lead, and leaves the non-lead alone", async () => {
        await connect(at("12:00"));
        await sameSetlist();
        await service();
        await attendance.recordYouTube(1, [later(120)], at("16:30"));
        await attendance.recordYouTube(1, [], at("16:40"));
        const { bot, calls } = fakeBot();
        const [out] = await delivery.deliverReports(at("16:45"), bot);
        const lead = (await attendance.listServices(1)).find((e) => e.service.platform === "mixlr")!.service.id;
        expect(out.posted).toEqual([lead]);
        await delivery.deliverReports(at("16:50"), bot);
        expect(calls).toHaveLength(1);
      });

      it("posts a group once when the lead has no readings but the partner has", async () => {
        await connect(at("12:00"));
        await sameSetlist();
        await attendance.recordYouTube(1, [video(null as unknown as number)], at("16:25"));
        await service();
        await attendance.recordYouTube(1, [], at("16:45"));
        const { bot, calls } = fakeBot();
        const all = await attendance.listServices(1);
        expect(all.find((e) => e.service.platform === "youtube")!.readings).toHaveLength(0);
        const [out] = await delivery.deliverReports(at("16:50"), bot);
        expect(out.posted).toHaveLength(1);
        expect(calls).toHaveLength(1);
        expect(calls[0].html).toContain("MIXLR ALL STATS");
      });

      it("posts a half-hour update on the lead when only the partner is live", async () => {
        await connect(at("12:00"));
        await sameSetlist();
        await service();
        for (let m = 30; m <= 65; m += 5) {
          await attendance.recordYouTube(1, [later(100 + m)], at(`${String(16 + Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`));
        }
        const { bot, calls } = fakeBot();
        const lead = (await attendance.listServices(1)).find((e) => e.service.platform === "mixlr")!.service.id;
        const [first] = await delivery.deliverReports(at("17:05"), bot);
        const [again] = await delivery.deliverReports(at("17:05"), bot);
        expect(first.updates).toEqual([lead]);
        expect(again.updates).toEqual([]);
        expect(calls).toHaveLength(1);
        expect(calls[0].html).toContain("Mixlr Stats");
        expect(calls[0].html).toContain("YouTube Stats");
      });
    });

    it("labels a YouTube-only group as YouTube attendance", async () => {
      await connect(at("12:00"));
      await attendance.recordYouTube(1, [video(120)], at("16:25"));
      await attendance.recordYouTube(1, [video(130)], at("16:35"));
      await attendance.recordYouTube(1, [], at("16:40"));
      const { bot, calls } = fakeBot();
      await delivery.deliverReports(at("16:40"), bot);
      expect(calls).toHaveLength(1);
      expect(calls[0].html).toContain("· YouTube attendance</b>");
    });

    describe("the engagement report", () => {
      const refreshed = async () => ({ kind: "ok" as const, value: [{ ...video(0, { live: false }), views: 500, likes: 20 }] });

      async function ended() {
        await attendance.recordYouTube(1, [video(120)], at("16:25"));
        await attendance.recordYouTube(1, [], at("16:40"));
        return (await attendance.listServices(1))[0].service.id;
      }

      it("is not sent without watch time, and not for a Mixlr service", async () => {
        const id = await ended();
        const { bot, calls } = fakeBot();
        expect(await delivery.sendEngagementNow(1, "CLC Ilorin", null, "-100", id, at("17:00"), bot, refreshed)).toBe("incomplete");
        expect(calls).toHaveLength(0);
        await service();
        const mixlrId = (await attendance.listServices(1)).find((s) => s.service.platform === "mixlr")!.service.id;
        expect(await delivery.sendEngagementNow(1, "CLC Ilorin", null, "-100", mixlrId, at("17:00"), bot, refreshed)).toBe("not-youtube");
        expect(await delivery.sendEngagementNow(1, "CLC Ilorin", null, "-100", 9999, at("17:00"), bot, refreshed)).toBe("gone");
      });

      it("takes the preacher from the group, so one typed on the Mixlr service counts", async () => {
        await sameSetlist();
        await service();
        const id = await ended();
        const mixlrId = (await attendance.listServices(1)).find((s) => s.service.platform === "mixlr")!.service.id;
        await attendance.saveTyped(1, mixlrId, { preacher: "Pastor Ade" });
        await attendance.saveTyped(1, id, { watchHours: 2.5, newSubscribers: 3 });
        const { bot, calls } = fakeBot();
        await delivery.sendEngagementNow(1, "CLC Ilorin", null, "-100", id, at("17:00"), bot, refreshed);
        expect(calls[0].html).toContain("Preacher: Pastor Ade");
      });

      it("sends the report with the refreshed views, and keeps stored ones when the refresh fails", async () => {
        const id = await ended();
        await attendance.saveTyped(1, id, { watchHours: 2.5, newSubscribers: 3 });
        const { bot, calls } = fakeBot();
        const failing = async () => ({ kind: "unreachable" as const, reason: "down" });
        expect(await delivery.sendEngagementNow(1, "CLC Ilorin", null, "-100", id, at("17:00"), bot, failing)).toMatchObject({ ok: true });
        expect(calls[0].html).toContain("Views - 10");
        expect(await delivery.sendEngagementNow(1, "CLC Ilorin", "CLC Lagos", "-100", id, at("17:00"), bot, refreshed)).toMatchObject({ ok: true });
        expect(calls[1].html).toMatch(/<pre>Good evening, Sirs and Mas\n\nCLC Lagos YouTube Live Stream Engagement Statistics/);
        expect(calls[1].html).toContain("Views - 500");
        expect(calls[1].html).toContain("Watch Time - 2.5 hours");
        expect(calls[1].html).toContain("YouTube engagement</b>");
      });
    });
  });
});

describe("connecting a chat", () => {
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "lightdesk-telegram-link-"));
    process.env.TURSO_DATABASE_URL = `file:${join(dir, "test.db")}`;
    process.env.TELEGRAM_BOT_TOKEN = "123:test-token";
    delete process.env.TURSO_AUTH_TOKEN;
    delete (globalThis as GlobalWithClient).__ldClient;
    vi.resetModules();
    const { ensureSchema } = await import("../src/db");
    telegramDb = await import("../src/db/telegram");
    delivery = await import("../src/lib/attendanceTelegram");
    await ensureSchema();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.TELEGRAM_BOT_TOKEN;
    (globalThis as GlobalWithClient).__ldClient?.close?.();
    delete (globalThis as GlobalWithClient).__ldClient;
    rmSync(dir, { recursive: true, force: true });
  });

  it("connects the chat that sent the waiting code, once, and only before it runs out", async () => {
    const now = at("12:00");
    await telegramDb.startLink(1, "ABCD2345", now);
    expect(await telegramDb.getTelegramLink(1, now)).toMatchObject({ chatTitle: null, code: "ABCD2345" });

    expect(await telegramDb.applyCodes([{ code: "WRONG123", chatId: "-1", chatTitle: "Other" }], now)).toEqual([]);
    const made = await telegramDb.applyCodes([{ code: "ABCD2345", chatId: "-100", chatTitle: "Media team" }], now + MIN);
    expect(made).toEqual([{ branchId: 1, branchName: "CLC Ilorin", chatId: "-100", chatTitle: "Media team" }]);
    // Used up: another chat sending it later changes nothing.
    expect(await telegramDb.applyCodes([{ code: "ABCD2345", chatId: "-999", chatTitle: "Stranger" }], now + 2 * MIN)).toEqual([]);
    expect(await telegramDb.getTelegramLink(1, now)).toMatchObject({ chatTitle: "Media team", code: null });

    await telegramDb.startLink(1, "LATE2345", now);
    expect(await telegramDb.applyCodes([{ code: "LATE2345", chatId: "-5", chatTitle: "Late" }], now + telegramDb.CODE_TTL_MS + 1)).toEqual([]);
    expect((await telegramDb.getTelegramLink(1, now)).chatTitle).toBe("Media team");
  });

  it("reads the bot's messages, connects the chat, tells it so, and acknowledges what it read", async () => {
    const now = Date.now();
    await telegramDb.startLink(1, "ABCD2345", now);
    const asked: { method: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const method = url.split("/").pop()!;
      const body = JSON.parse(String(init.body));
      asked.push({ method, body });
      if (method === "getUpdates" && body.offset === undefined) {
        return Response.json({ ok: true, result: [{ update_id: 7, message: { text: "/start@LightdeskBot ABCD2345", chat: { id: -100, title: "Media team" } } }] });
      }
      if (method === "getUpdates") return Response.json({ ok: true, result: [] });
      return Response.json({ ok: true, result: { message_id: 1 } });
    });
    expect(await delivery.collectCodes(now)).toBe(1);
    expect((await telegramDb.getTelegramLink(1, now)).chatTitle).toBe("Media team");
    expect(asked.some((a) => a.method === "getUpdates" && a.body.offset === 8)).toBe(true);
    const told = asked.find((a) => a.method === "sendMessage");
    expect(told?.body.chat_id).toBe("-100");
    expect(String(told?.body.text)).toContain("CLC Ilorin's Mixlr attendance will be posted here");
  });

  it("doesn't ask the bot when no branch is waiting for a code", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await delivery.collectCodes(Date.now())).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
