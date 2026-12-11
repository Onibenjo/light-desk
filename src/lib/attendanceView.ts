/**
 * What the attendance routes send and the attendance pages read: one place for
 * the shapes, the code that builds them, and the guards that check them on
 * arrival, so the two sides cannot drift apart.
 */
import type { Platform, ServiceRecord, ServiceWithReadings, YouTubeFigures } from "@/db/attendance";
import { halfHourMarks, summarise, type Mark, type Reading, type Summary } from "./attendance";

/** One row of the list at /attendance. */
export interface ServiceSummary {
  id: number;
  title: string;
  platform: Platform;
  startedAt: number;
  endedAt: number | null;
  /** How many readings were taken. */
  readings: number;
  average: number | null;
  basis: Summary["basis"];
  peak: number | null;
  /** The most recent reading: what "listening now" shows while the service is on air. */
  latest: Reading | null;
  /** The service order used, by name. Null when none is recorded or it has since been deleted. */
  setlistName: string | null;
}

export interface AttendanceList {
  branch: string;
  /** The branch's Mixlr channel name. Null until an admin sets it; nothing is recorded before then. */
  channel: string | null;
  /** True on a device unlocked with the admin PIN: it may set the channel and delete a service. */
  admin: boolean;
  services: ServiceSummary[];
  telegram: TelegramStatus;
  /** The branch's YouTube channel and whether recording from it is working. */
  youtube: YouTubeStatus;
  /** The name that heads the engagement report; null means the branch's name. */
  reportHeading: string | null;
}

export interface YouTubeStatus {
  /** False when the server has no YOUTUBE_API_KEY: the feature is off. */
  configured: boolean;
  channel: { id: string; title: string } | null;
  /** Why the last look failed, until one works. */
  error: string | null;
  /** When the daily allowance is used up, the time counts resume. */
  quotaUntil: number | null;
}

/** Where the branch's reports are posted on Telegram, as the attendance page shows it. */
export interface TelegramStatus {
  /** False when the server has no TELEGRAM_BOT_TOKEN: the feature is off. */
  configured: boolean;
  /** The connected chat's name; null when none is connected. */
  chat: string | null;
  /** Why the last post failed, until one works. */
  error: string | null;
  /** The code waiting to be sent to the bot, and the bot's @name to send it to. Admin only. */
  code: string | null;
  codeExpires: number | null;
  bot: string | null;
}

export interface ServiceDetail {
  branch: string;
  admin: boolean;
  service: ServiceRecord;
  readings: Reading[];
  marks: Mark[];
  summary: Summary;
  /** What YouTube reported and what was typed; null for a Mixlr service. */
  figures: YouTubeFigures | null;
  /** The rest of the group: the same occasion on the other platform. */
  partners: { service: ServiceRecord; readings: Reading[]; marks: Mark[]; summary: Summary; figures: YouTubeFigures | null }[];
  reportHeading: string | null;
  /** The zone the Telegram reports are written in, which the copied engagement report uses too. */
  reportTimeZone: string;
  /** The service order used, with its items' titles in order. */
  setlist: { id: number; name: string; items: { kind: string; title: string }[] } | null;
  /** Every service order of the branch, to choose from. */
  setlists: { id: number; name: string; active: boolean }[];
  /** The Telegram chat the report can be sent to; null when none is connected. */
  telegramChat: string | null;
}

/** The half-hour marks and the summary for one service: the one place both routes get them from. */
export function figures({ service, readings }: ServiceWithReadings, now: number = Date.now()): { marks: Mark[]; summary: Summary } {
  const marks = halfHourMarks(readings, service.startedAt, service.scheduledStart, service.endedAt === null ? now : Infinity);
  return { marks, summary: summarise(readings, marks) };
}

export function toSummary(entry: ServiceWithReadings, setlistName: string | null): ServiceSummary {
  const { service, readings } = entry;
  const { summary } = figures(entry);
  return {
    id: service.id,
    title: service.title,
    platform: service.platform,
    startedAt: service.startedAt,
    endedAt: service.endedAt,
    readings: readings.length,
    average: summary.average,
    basis: summary.basis,
    peak: summary.peak?.listeners ?? null,
    latest: readings.length > 0 ? readings[readings.length - 1] : null,
    setlistName,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Enough to tell the list from a proxy's page or someone else's JSON. */
export function isAttendanceList(v: unknown): v is AttendanceList {
  return isRecord(v) && typeof v.branch === "string" && (v.channel === null || typeof v.channel === "string") && Array.isArray(v.services) && isTelegramStatus(v.telegram);
}

export function isTelegramStatus(v: unknown): v is TelegramStatus {
  return isRecord(v) && typeof v.configured === "boolean" && (v.chat === null || typeof v.chat === "string") && (v.code === null || typeof v.code === "string");
}

export function isServiceDetail(v: unknown): v is ServiceDetail {
  return isRecord(v) && isRecord(v.service) && typeof v.service.id === "number" && Array.isArray(v.readings) && Array.isArray(v.marks) && isRecord(v.summary) && Array.isArray(v.setlists);
}
