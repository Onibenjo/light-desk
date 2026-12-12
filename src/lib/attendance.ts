/**
 * The arithmetic of an attendance record, kept free of the database and the
 * network so it can be tested on its own.
 *
 * The media team's manual routine: a service starts at 5:30pm, someone opens
 * Mixlr at 6:00, 6:30, 7:00, 7:30… and writes down how many are listening, and
 * afterwards the numbers are averaged. Lightdesk takes a reading every minute
 * instead (`POLL_MS`), and gives each half hour the highest of its readings, so
 * the report is the one the team already sends, but a rush of listeners
 * between two of the team's looks is counted rather than missed.
 *
 * Everything here works in epoch milliseconds. Half-hour marks fall on the same
 * instants in every time zone whose offset is a whole or half hour, which
 * includes Nigeria (UTC+1), so the server never needs to know where the branch is.
 */

export const MINUTE = 60_000;
export const HALF_HOUR = 30 * MINUTE;

/** How often Mixlr is read, on the clock: :00, :01, :02… so a reading lands on every half hour. */
export const POLL_MS = MINUTE;

/**
 * How often YouTube is read: every fifth round. Each look spends some of the
 * API key's daily allowance, which a reading a minute would use up.
 */
export const YOUTUBE_POLL_MS = 5 * MINUTE;

/** The minute a reading is filed under: the one nearest it, as the `listener_readings_minute` index (schemaSql.ts) files it. */
export function slotOf(at: number): number {
  return Math.floor((at + POLL_MS / 2) / POLL_MS) * POLL_MS;
}

/**
 * How long after the last reading a half hour still closes. A service that
 * went off air at 6:57 still gets its 7:00 line, the peak of 6:31 to 6:57.
 */
export const MARK_TOLERANCE_MS = 6 * MINUTE;

/**
 * A scheduled start this close to the real one is the service's start. Further
 * apart than this, the schedule is about some other occasion (an event left
 * running, a broadcast started under the wrong event) and the real start is used.
 */
const SCHEDULE_TRUST_MS = 60 * MINUTE;

/** An open service with no reading for this long has probably lost its poller, not its listeners. */
export const STALE_MS = 12 * MINUTE;

export interface Reading {
  /** When the count was read, epoch milliseconds. */
  at: number;
  listeners: number;
}

/** One half-hour line of the report: the highest reading of the half hour that ends at `at`. `listeners` is null when that half hour has no reading. */
export interface Mark {
  at: number;
  listeners: number | null;
}

export interface Summary {
  /** Rounded to a whole person. Null when there is nothing to average. */
  average: number | null;
  /**
   * What `average` is the average of: the half-hour peaks, one per half hour as
   * the team has always counted, or every reading when the service was too
   * short to have a half hour.
   */
  basis: "half-hour" | "all" | null;
  /** The highest reading of all, not just of the half-hour ones, and when it was. */
  peak: Reading | null;
}

/**
 * The half-hour times the team would have logged, each with the highest
 * reading of the half hour that ends there: 6:00 is the peak of 5:31 to 6:00.
 *
 * The marks are on the clock's hour and half hour. The first is half an hour
 * after the service's start, where "start" is the scheduled time when Mixlr has
 * one near the real start (a 5:30pm service that went live at 5:24 is still a
 * 5:30 service, first mark 6:00), and the real start otherwise, taken to the
 * nearest half hour. Marks stop at the last reading, and at `until` (now, for a
 * service still on air). Marks from before the first reading are dropped — a
 * service that went live late has no number for them — but a half hour in the
 * middle with no reading at all stays, as a mark with none, so a hole in the
 * record is visible rather than averaged away.
 */
export function halfHourMarks(readings: Reading[], startedAt: number, scheduledStart: number | null, until: number = Infinity): Mark[] {
  if (readings.length === 0) return [];
  const sorted = [...readings].sort((a, b) => a.at - b.at);
  const first = sorted[0].at;
  const last = sorted[sorted.length - 1].at;

  const start = scheduledStart !== null && Math.abs(scheduledStart - startedAt) <= SCHEDULE_TRUST_MS ? scheduledStart : startedAt;
  const reference = Math.round(start / HALF_HOUR) * HALF_HOUR;

  const marks: Mark[] = [];
  // `until` is now while the service is on air: the half hour to 7:00 is not over at 6:55.
  const stop = Math.min(last + MARK_TOLERANCE_MS, until);
  const firstSlot = slotOf(first);
  for (let at = reference + HALF_HOUR; at <= stop; at += HALF_HOUR) {
    if (at < firstSlot) continue;
    // By the minute each reading is filed under, so the 6:00 reading (taken a hair after 6:00) closes the half hour to 6:00.
    let peak: number | null = null;
    for (const r of sorted) {
      const slot = slotOf(r.at);
      if (slot > at - HALF_HOUR && slot <= at && (peak === null || r.listeners > peak)) peak = r.listeners;
    }
    marks.push({ at, listeners: peak });
  }
  return marks;
}

/** Average and peak for one service. */
export function summarise(readings: Reading[], marks: Mark[]): Summary {
  if (readings.length === 0) return { average: null, basis: null, peak: null };
  const marked = marks.flatMap((m) => (m.listeners === null ? [] : [m.listeners]));
  const basis = marked.length > 0 ? "half-hour" : "all";
  const counted = basis === "half-hour" ? marked : readings.map((r) => r.listeners);
  const average = Math.round(counted.reduce((sum, n) => sum + n, 0) / counted.length);
  // The earliest of equal highs: "it peaked at 6:45" is when it first got there.
  const peak = readings.reduce((best, r) => (r.listeners > best.listeners || (r.listeners === best.listeners && r.at < best.at) ? r : best));
  return { average, basis, peak };
}

/** The wall-clock parts of an instant: in the reader's own time zone, or in `timeZone` (the server writing a Telegram report). */
export function wall(ms: number, timeZone?: string): { year: number; month: number; day: number; weekday: number; hours: number; minutes: number } {
  const d = new Date(ms);
  if (!timeZone) return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate(), weekday: d.getDay(), hours: d.getHours(), minutes: d.getMinutes() };
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(d);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    year: Number(part("year")),
    month: Number(part("month")) - 1,
    day: Number(part("day")),
    weekday: WEEKDAYS.indexOf(part("weekday")),
    hours: Number(part("hour")) % 24,
    minutes: Number(part("minute")),
  };
}

/** "6:00pm", "11:05am", "12:30pm" — the way the team writes a time, in the reader's own time zone unless one is given. */
export function formatClock(ms: number, timeZone?: string): string {
  const { hours: h, minutes } = wall(ms, timeZone);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(minutes).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Wed 11 Nov 2026" for the reader's local day, the same shape the log uses. */
export function formatDay(ms: number, timeZone?: string): string {
  const d = wall(ms, timeZone);
  return `${WEEKDAYS[d.weekday]} ${d.day} ${MONTHS[d.month]} ${d.year}`;
}

/** "1 listener", "37 listeners". */
export function listenersLabel(n: number): string {
  return `${n} ${n === 1 ? "listener" : "listeners"}`;
}

export interface ReportInput {
  title: string;
  branch: string;
  startedAt: number;
  marks: Mark[];
  summary: Summary;
  /** Write the times in this zone rather than the reader's: the server has no reader. */
  timeZone?: string;
  /** The half-hour update sent while the service is on air, rather than the full report. */
  live?: boolean;
}

/** "8:00 AM", the way the team writes times in its reports. */
export function reportClock(ms: number, timeZone?: string): string {
  const { hours: h, minutes } = wall(ms, timeZone);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(minutes).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** "8:00 AM - 8:30 AM = 31": the half hour that ends at the mark, and its peak. */
export function halfHourLine(m: Mark & { listeners: number }, timeZone?: string): string {
  return `${reportClock(m.at - HALF_HOUR, timeZone)} - ${reportClock(m.at, timeZone)} = ${m.listeners}`;
}

/**
 * The attendance report as the team sends it on WhatsApp. Live, it is the
 * latest half hour:
 *
 *   Midweek Service
 *   Wed 11 Nov 2026 · CLC Ilorin
 *   Mixlr Stats
 *   8:00 AM - 8:30 AM = 31
 *
 * and at the end, every half hour's figure, the average and the highest half
 * hour. A half hour with no reading is left out, as it is left out of the
 * average: a dash would be read as zero.
 */
export function attendanceReport({ title, branch, startedAt, marks, summary, timeZone, live = false }: ReportInput): string {
  const day = `${formatDay(startedAt, timeZone)} · ${branch}`;
  const marked = marks.filter((m): m is Mark & { listeners: number } => m.listeners !== null);
  if (live) {
    const latest = marked[marked.length - 1];
    return [title, day, "Mixlr Stats", latest ? halfHourLine(latest, timeZone) : "No readings yet."].join("\n");
  }
  const block = statsBlock("MIXLR", marks, summary, timeZone);
  if (block === null) return [title, day, "", "No readings were taken."].join("\n");
  return [title, day, "", ...block].join("\n");
}

/**
 * One platform's ALL / AVERAGE / HIGHEST section, headed `<label> ALL STATS`,
 * as lines. Null when the platform has no readings.
 */
export function statsBlock(label: string, marks: Mark[], summary: Summary, timeZone?: string): string[] | null {
  if (summary.average === null) return null;
  const marked = marks.filter((m): m is Mark & { listeners: number } => m.listeners !== null);
  const lines: string[] = [];
  if (marked.length > 0) {
    let highest = marked[0];
    for (const m of marked) if (m.listeners > highest.listeners) highest = m;
    lines.push(`${label} ALL STATS`, marked.map((m) => m.listeners).join(", "), "", "AVERAGE STATS", String(summary.average), "", "HIGHEST STATS", halfHourLine(highest, timeZone));
  } else {
    // Too short for a half hour: the average is of every reading, and the highest is the peak reading.
    lines.push(`${label} ALL STATS`, "(no full half hour)", "", "AVERAGE STATS", String(summary.average));
    if (summary.peak) lines.push("", "HIGHEST STATS", `${reportClock(summary.peak.at, timeZone)} = ${summary.peak.listeners}`);
  }
  return lines;
}
