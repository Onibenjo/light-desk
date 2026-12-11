import { describe, it, expect } from "vitest";
import { attendanceReport, halfHourMarks, summarise, MINUTE, type Reading } from "../src/lib/attendance";
import { combinedReport, engagementReport, engagementReady, greeting, groupLead, groupMembers, groupText, liveUpdate, longDay, shownLikes, shownViews } from "../src/lib/attendanceReports";
import type { ServiceWithReadings, YouTubeFigures } from "../src/db/attendance";

const TZ = "Africa/Lagos";
const at = (hhmm: string, day = "2026-12-10") => Date.parse(`${day}T${hhmm}:00.000Z`); // Lagos is UTC+1
const lagos = (hhmm: string, day = "2026-12-10") => at(hhmm, day) - 60 * MINUTE;

/** Readings every five minutes from the start, with the half-hour ones given and the rest repeating the last. */
function figures(start: string, counts: number[]): { marks: ReturnType<typeof halfHourMarks>; summary: ReturnType<typeof summarise> } {
  const startMs = lagos(start);
  const readings: Reading[] = [];
  for (let i = 0; i <= counts.length * 6; i++) readings.push({ at: startMs + i * 5 * MINUTE, listeners: i % 6 === 0 && i > 0 ? counts[i / 6 - 1] : 0 });
  const marks = halfHourMarks(readings.filter((r) => r.listeners > 0), startMs, startMs);
  return { marks, summary: summarise(readings.filter((r) => r.listeners > 0), marks) };
}

const title = "Freedom Conference Day 2 | Evening Session";
const startedAt = lagos("18:30");

describe("combinedReport", () => {
  const mixlr = figures("18:30", [76, 117, 125, 112]);
  const youtube = figures("18:30", [524, 656, 787, 785]);

  it("matches the combined sample", () => {
    expect(combinedReport({ title, branch: "CLC Global", startedAt, timeZone: TZ, mixlr, youtube: { ...youtube, views: 2900, likes: 236 }, downtime: "1 h (4 issues)" })).toBe(
      [
        title,
        "Thu 10 Dec 2026 · CLC Global",
        "",
        "MIXLR ALL STATS",
        "76, 117, 125, 112",
        "",
        "AVERAGE STATS",
        "108",
        "",
        "HIGHEST STATS",
        "7:30 PM - 8:00 PM = 125",
        "",
        "YOUTUBE ALL STATS",
        "524, 656, 787, 785",
        "",
        "AVERAGE STATS",
        "688",
        "",
        "HIGHEST STATS",
        "7:30 PM - 8:00 PM = 787",
        "",
        "YOUTUBE ENGAGEMENT",
        "Views - 2900",
        "Likes - 236",
        "",
        "Downtime: 1 h (4 issues)",
      ].join("\n"),
    );
  });

  it("is today's report for Mixlr alone, plus downtime when typed", () => {
    const base = { title, branch: "CLC Global", startedAt, timeZone: TZ };
    const today = attendanceReport({ ...base, ...mixlr });
    expect(combinedReport({ ...base, mixlr, youtube: null, downtime: null })).toBe(today);
    expect(combinedReport({ ...base, mixlr, youtube: null, downtime: "1 h (4 issues)" })).toBe(`${today}\n\nDowntime: 1 h (4 issues)`);
  });

  it("leaves out the Mixlr sections for YouTube alone", () => {
    const out = combinedReport({ title, branch: "CLC Global", startedAt, timeZone: TZ, mixlr: null, youtube: { ...youtube, views: 10, likes: null }, downtime: null });
    expect(out).not.toContain("MIXLR");
    expect(out).toContain("YOUTUBE ALL STATS");
    expect(out).toContain("Views - 10");
    expect(out).not.toContain("Likes");
  });

  it("says so when nothing was read", () => {
    const none = { marks: [], summary: summarise([], []) };
    expect(combinedReport({ title, branch: "B", startedAt, timeZone: TZ, mixlr: none, youtube: null, downtime: null })).toBe(attendanceReport({ title, branch: "B", startedAt, timeZone: TZ, ...none }));
  });
});

describe("engagementReport", () => {
  const input = { heading: "Freedom On Air CLC", title, startedAt, preacher: "Apostle Segun Obadje", views: 5084, likes: 244, watchHours: 2356.6, newSubscribers: 13, now: lagos("22:48"), timeZone: TZ };

  it("matches the engagement sample", () => {
    expect(engagementReport(input)).toBe(
      [
        "Good evening, Sirs and Mas",
        "",
        "Freedom On Air CLC YouTube Live Stream Engagement Statistics",
        "",
        `${title} || Thursday, 10th December 2026`,
        "",
        "Preacher: Apostle Segun Obadje",
        "",
        "• Statistics:",
        "Views - 5084",
        "Watch Time - 2356.6 hours",
        "Subscribers - 13",
        "Likes - 244",
      ].join("\n"),
    );
  });

  it("omits the preacher and its blank line", () => {
    const out = engagementReport({ ...input, preacher: null });
    expect(out).not.toContain("Preacher:");
    expect(out).not.toContain("\n\n\n");
    expect(out).toContain("|| Thursday, 10th December 2026\n\n• Statistics:");
  });

  it("writes watch time with one decimal", () => {
    expect(engagementReport({ ...input, watchHours: 654 })).toContain("Watch Time - 654.0 hours");
  });
});

describe("longDay and greeting", () => {
  it("uses ordinals", () => {
    const ordinals = [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map((d) => longDay(Date.parse(`2026-12-${String(d).padStart(2, "0")}T12:00:00Z`), TZ).split(" ")[1]);
    expect(ordinals).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "31st"]);
    expect(longDay(Date.parse("2026-12-10T12:00:00Z"), TZ)).toBe("Thursday, 10th December 2026");
  });

  it("greets by the hour", () => {
    const g = (hhmm: string) => greeting(lagos(hhmm), TZ);
    expect(g("11:59")).toBe("Good morning, Sirs and Mas");
    expect(g("12:00")).toBe("Good afternoon, Sirs and Mas");
    expect(g("15:59")).toBe("Good afternoon, Sirs and Mas");
    expect(g("16:00")).toBe("Good evening, Sirs and Mas");
  });
});

describe("groupMembers", () => {
  const svc = (id: number, platform: "mixlr" | "youtube", from: string, to: string | null, setlistId: number | null = 5): ServiceWithReadings => ({
    service: { id, title: "T", startedAt: lagos(from), endedAt: to === null ? null : lagos(to), scheduledStart: null, scheduledEnd: null, setlistId, platform, preacher: null, downtime: null, youtubeSeenAt: null },
    readings: [],
    figures: null,
  });
  const now = lagos("23:00");
  const ids = (m: ServiceWithReadings[]) => m.map((x) => x.service.id);

  it("pairs the same setlist and overlap", () => {
    const m = svc(1, "mixlr", "18:00", "20:00");
    const y = svc(2, "youtube", "18:10", "20:10");
    expect(ids(groupMembers(m, [m, y], now))).toEqual([1, 2]);
    expect(ids(groupMembers(y, [m, y], now))).toEqual([1, 2]);
    expect(groupLead(groupMembers(y, [m, y], now)).service.id).toBe(1);
  });

  it("leaves a service alone when the other starts after it ended", () => {
    const m = svc(1, "mixlr", "18:00", "20:00");
    expect(ids(groupMembers(m, [m, svc(2, "youtube", "20:30", "21:00")], now))).toEqual([1]);
  });

  it("leaves a service alone on another setlist or none", () => {
    const m = svc(1, "mixlr", "18:00", "20:00");
    expect(ids(groupMembers(m, [m, svc(2, "youtube", "18:00", "20:00", 6)], now))).toEqual([1]);
    const none = svc(3, "mixlr", "18:00", "20:00", null);
    expect(ids(groupMembers(none, [none, svc(4, "youtube", "18:00", "20:00", null)], now))).toEqual([3]);
  });

  it("takes the earlier of two overlapping YouTube services", () => {
    const m = svc(1, "mixlr", "18:00", "20:00");
    expect(ids(groupMembers(m, [m, svc(3, "youtube", "18:40", "19:30"), svc(2, "youtube", "18:20", "19:00")], now))).toEqual([1, 2]);
  });

  it("treats an open service as running until now", () => {
    const m = svc(1, "mixlr", "18:00", null);
    expect(ids(groupMembers(m, [m, svc(2, "youtube", "22:00", null)], now))).toEqual([1, 2]);
  });
});

describe("liveUpdate", () => {
  const { marks } = figures("18:30", [76, 117]);
  const base = { title, branch: "CLC Global", startedAt, timeZone: TZ };

  it("is today's live text for Mixlr alone", () => {
    const f = figures("18:30", [76, 117]);
    expect(liveUpdate({ ...base, mixlr: marks[1], youtube: undefined })).toBe(attendanceReport({ ...base, ...f, live: true }));
  });

  it("lists both platforms, with no readings yet where there are none", () => {
    expect(liveUpdate({ ...base, mixlr: marks[1], youtube: null })).toBe(
      [title, "Thu 10 Dec 2026 · CLC Global", "Mixlr Stats", "7:00 PM - 7:30 PM = 117", "YouTube Stats", "No readings yet."].join("\n"),
    );
    expect(liveUpdate({ ...base, mixlr: marks[0], youtube: marks[1] })).toContain("YouTube Stats\n7:00 PM - 7:30 PM = 117");
  });
});

describe("figures helpers", () => {
  const f: YouTubeFigures = { views: 10, likes: 2, fetchedAt: 1, viewsTyped: 20, likesTyped: null, watchHours: 1, newSubscribers: 0 };
  it("prefers typed counts", () => {
    expect(shownViews(f)).toBe(20);
    expect(shownLikes(f)).toBe(2);
  });
  it("is ready only with everything known", () => {
    expect(engagementReady(f)).toBe(true);
    expect(engagementReady(null)).toBe(false);
    expect(engagementReady({ ...f, watchHours: null })).toBe(false);
    expect(engagementReady({ ...f, newSubscribers: null })).toBe(false);
    expect(engagementReady({ ...f, views: null, viewsTyped: null })).toBe(false);
    expect(engagementReady({ ...f, likes: null })).toBe(false);
    expect(engagementReady({ ...f, likes: null, likesTyped: 3 })).toBe(true);
  });
});

describe("groupText", () => {
  const member = (id: number, preacher: string | null, downtime: string | null) =>
    ({ service: { id, preacher, downtime }, readings: [], figures: null }) as unknown as ServiceWithReadings;
  it("takes the lead's value first, then the others in group order, skipping empty ones", () => {
    const group = [member(1, null, "20 min no sound"), member(2, "Pastor A", "later"), member(3, "Pastor B", null)];
    expect(groupText(group, "preacher")).toBe("Pastor A");
    expect(groupText(group, "downtime")).toBe("20 min no sound");
    expect(groupText([member(1, "Lead", null), member(2, "Other", null)], "preacher")).toBe("Lead");
    expect(groupText([member(1, "", null)], "preacher")).toBeNull();
  });
});
