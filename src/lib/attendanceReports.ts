/**
 * The two reports a YouTube-era service produces, and the grouping that decides
 * which Mixlr and YouTube services are one occasion. Pure functions: no
 * database, no network.
 */
import { formatDay, halfHourLine, statsBlock, wall, type Mark, type Summary } from "./attendance";
import type { ServiceWithReadings, YouTubeFigures } from "../db/attendance";

/**
 * The service plus, for each other platform, the earliest-started candidate on
 * the same setlist whose time overlaps the service's. Sorted by start, then id.
 */
export function groupMembers(service: ServiceWithReadings, candidates: ServiceWithReadings[], now: number): ServiceWithReadings[] {
  const own = service.service;
  if (own.setlistId === null) return [service];
  const from = own.startedAt;
  const to = own.endedAt ?? now;
  const best = new Map<string, ServiceWithReadings>();
  for (const c of candidates) {
    const s = c.service;
    if (s.id === own.id || s.platform === own.platform || s.setlistId !== own.setlistId) continue;
    if (s.startedAt > to || (s.endedAt ?? now) < from) continue;
    const held = best.get(s.platform);
    if (!held || s.startedAt < held.service.startedAt || (s.startedAt === held.service.startedAt && s.id < held.service.id)) best.set(s.platform, c);
  }
  return [service, ...best.values()].sort((a, b) => a.service.startedAt - b.service.startedAt || a.service.id - b.service.id);
}

export function groupLead(members: ServiceWithReadings[]): ServiceWithReadings {
  return members[0];
}

/**
 * The preacher or downtime of a group: the lead's if it has one, else the first
 * other member's, in group order. Empty text counts as none.
 */
export function groupText(members: { service: { preacher: string | null; downtime: string | null } }[], field: "preacher" | "downtime"): string | null {
  for (const m of members) if (m.service[field]) return m.service[field];
  return null;
}

export interface PlatformFigures {
  marks: Mark[];
  summary: Summary;
}

export const shownViews = (f: YouTubeFigures): number | null => f.viewsTyped ?? f.views;
export const shownLikes = (f: YouTubeFigures): number | null => f.likesTyped ?? f.likes;

export function engagementReady(f: YouTubeFigures | null): boolean {
  return f !== null && f.watchHours !== null && f.newSubscribers !== null && shownViews(f) !== null && shownLikes(f) !== null;
}

export function combinedReport(input: {
  title: string;
  branch: string;
  startedAt: number;
  timeZone?: string;
  mixlr: PlatformFigures | null;
  youtube: (PlatformFigures & { views: number | null; likes: number | null }) | null;
  downtime: string | null;
}): string {
  const { title, branch, startedAt, timeZone, mixlr, youtube, downtime } = input;
  const sections: string[][] = [];
  const m = mixlr && statsBlock("MIXLR", mixlr.marks, mixlr.summary, timeZone);
  if (m) sections.push(m);
  const y = youtube && statsBlock("YOUTUBE", youtube.marks, youtube.summary, timeZone);
  if (y) sections.push(y);
  if (sections.length === 0) sections.push(["No readings were taken."]);
  if (youtube) {
    const lines: string[] = [];
    if (youtube.views !== null) lines.push(`Views - ${youtube.views}`);
    if (youtube.likes !== null) lines.push(`Likes - ${youtube.likes}`);
    if (lines.length > 0) sections.push(["YOUTUBE ENGAGEMENT", ...lines]);
  }
  if (downtime) sections.push([`Downtime: ${downtime}`]);
  return [title, `${formatDay(startedAt, timeZone)} · ${branch}`, "", sections.map((s) => s.join("\n")).join("\n\n")].join("\n");
}

export function liveUpdate(input: {
  title: string;
  branch: string;
  startedAt: number;
  timeZone?: string;
  mixlr: Mark | null | undefined;
  youtube: Mark | null | undefined;
}): string {
  const { title, branch, startedAt, timeZone, mixlr, youtube } = input;
  const lines = [title, `${formatDay(startedAt, timeZone)} · ${branch}`];
  const line = (label: string, m: Mark | null) => {
    lines.push(`${label} Stats`, m && m.listeners !== null ? halfHourLine({ ...m, listeners: m.listeners }, timeZone) : "No readings yet.");
  };
  if (mixlr !== undefined) line("Mixlr", mixlr);
  if (youtube !== undefined) line("YouTube", youtube);
  return lines.join("\n");
}

const LONG_WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function ordinal(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10 < 4 ? n % 10 : 0]}`;
}

/** "Thursday, 10th December 2026". */
export function longDay(ms: number, timeZone?: string): string {
  const d = wall(ms, timeZone);
  return `${LONG_WEEKDAYS[d.weekday]}, ${ordinal(d.day)} ${LONG_MONTHS[d.month]} ${d.year}`;
}

export function greeting(now: number, timeZone?: string): string {
  const { hours } = wall(now, timeZone);
  return `Good ${hours < 12 ? "morning" : hours < 16 ? "afternoon" : "evening"}, Sirs and Mas`;
}

export function engagementReport(input: {
  heading: string;
  title: string;
  startedAt: number;
  preacher: string | null;
  views: number;
  likes: number;
  watchHours: number;
  newSubscribers: number;
  now: number;
  timeZone?: string;
}): string {
  const { heading, title, startedAt, preacher, views, likes, watchHours, newSubscribers, now, timeZone } = input;
  return [
    greeting(now, timeZone),
    "",
    `${heading} YouTube Live Stream Engagement Statistics`,
    "",
    `${title} || ${longDay(startedAt, timeZone)}`,
    "",
    ...(preacher ? [`Preacher: ${preacher}`, ""] : []),
    "• Statistics:",
    `Views - ${views}`,
    `Watch Time - ${watchHours.toFixed(1)} hours`,
    `Subscribers - ${newSubscribers}`,
    `Likes - ${likes}`,
  ].join("\n");
}
