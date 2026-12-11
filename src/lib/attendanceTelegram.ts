import { findService, groupOf, refreshFigures, videoIdOf, type ServiceWithReadings } from "@/db/attendance";
import { anyCodeWaiting, applyCodes, branchesWithTelegram, claimReport, claimUpdate, markEdited, markPosted, postedAmong, releaseReport, releaseUpdate, reportsDue, reportsPosted, servicesLive, setTelegramError } from "@/db/telegram";
import type { Mark } from "./attendance";
import { combinedReport, engagementReady, engagementReport, groupLead, groupText, liveUpdate, shownLikes, shownViews } from "./attendanceReports";
import { fetchVideos, type YouTubeResult, type YouTubeVideo } from "./youtube";
import { figures } from "./attendanceView";
import { codesIn, editHtml, reportMessage, reportTimeZone, sendHtml, takeUpdates, telegramConfigured, type BotResult } from "./telegram";

/** A report is posted for a service that ended up to this long ago: a server down over the service still posts it when it is back the same day. */
const POST_WINDOW_MS = 12 * 60 * 60 * 1000;

/** A posted report is kept up to date for services started this recently: long enough for any service that drops and comes back. */
const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** A YouTube service not seen live for this long counts as ended when deciding whether its group's report is due. */
const YOUTUBE_STALE_MS = 30 * 60 * 1000;

/** True for an open service that still holds its group's report back. */
const holdsReport = (m: ServiceWithReadings, now: number): boolean =>
  m.service.endedAt === null && !(m.service.platform === "youtube" && now - (m.service.youtubeSeenAt ?? m.service.startedAt) > YOUTUBE_STALE_MS);

/** What goes under the report while the service it is about is on air again. */
export const BACK_ON_AIR = "On air again — this report updates when the service ends.";

/** What goes under a half-hour update posted while the service is live. */
export const SO_FAR = "Live — the report so far. Another comes every half hour, and the full report when the service ends.";

/** The Bot API calls the round makes, swappable in tests. */
export interface Bot {
  send: (chatId: string, html: string) => Promise<BotResult<number>>;
  edit: (chatId: string, messageId: number, html: string) => Promise<BotResult<true>>;
}

const realBot: Bot = { send: sendHtml, edit: editHtml };

/** The Telegram message for one group of services (one occasion, one or two platforms), as it stands at `now`. */
export function messageFor(group: ServiceWithReadings[], branchName: string, now: number, liveNote: string = BACK_ON_AIR): string {
  const lead = groupLead(group).service;
  const timeZone = reportTimeZone();
  const mixlr = group.find((m) => m.service.platform === "mixlr");
  const youtube = group.find((m) => m.service.platform === "youtube");
  const onAir = group.some((m) => m.service.endedAt === null);
  const mixlrFigures = mixlr && figures(mixlr, now);
  const youtubeFigs = youtube && figures(youtube, now);
  const latest = (f: { marks: Mark[] } | undefined) => (f ? f.marks.filter((m) => m.listeners !== null).at(-1) ?? null : undefined);
  const downtime = groupText(group, "downtime");
  const report =
    onAir && liveNote === SO_FAR
      ? liveUpdate({ title: lead.title, branch: branchName, startedAt: lead.startedAt, timeZone, mixlr: latest(mixlrFigures), youtube: latest(youtubeFigs) })
      : combinedReport({
          title: lead.title,
          branch: branchName,
          startedAt: lead.startedAt,
          timeZone,
          mixlr: mixlrFigures ?? null,
          youtube: youtube && youtubeFigs ? { ...youtubeFigs, views: youtube.figures ? shownViews(youtube.figures) : null, likes: youtube.figures ? shownLikes(youtube.figures) : null } : null,
          downtime,
        });
  const label = mixlr && youtube ? "Mixlr and YouTube attendance" : youtube ? "YouTube attendance" : "Mixlr attendance";
  return reportMessage(branchName, report, onAir ? liveNote : undefined, label);
}

export type DeliveryOutcome = { branchId: number; updates: number[]; posted: number[]; edited: number[]; error: string | null };

/**
 * The half-hour mark a live service's update is due for: the latest mark with a
 * reading, once a reading at or after it has come in (until then a nearer one
 * may still arrive and change its number). Null when there is none yet.
 */
export function updateMark(entry: ServiceWithReadings, now: number): number | null {
  if (entry.readings.length === 0) return null;
  const lastAt = Math.max(...entry.readings.map((r) => r.at));
  const { marks } = figures(entry, now);
  for (let i = marks.length - 1; i >= 0; i--) {
    if (marks[i].listeners !== null && marks[i].at <= lastAt) return marks[i].at;
  }
  return null;
}

/**
 * While a service is live, posts the report so far at each half hour, as the
 * team used to send it. Posts each ended service's report to its branch's Telegram chat, once, and
 * edits a posted report when its service has changed since: it came back on
 * air (a dropped encoder) and the report now says so, or it ended again with
 * more readings. Run at the end of every attendance round.
 *
 * A service with no readings has nothing to report and is skipped. A failed
 * post is let go and tried again next round, and the failure is shown on
 * /attendance until a post works.
 */
export async function deliverReports(now: number = Date.now(), bot: Bot = realBot): Promise<DeliveryOutcome[]> {
  if (!telegramConfigured()) return [];
  const targets = await branchesWithTelegram();
  const outcomes: DeliveryOutcome[] = [];
  for (const t of targets) {
    const outcome: DeliveryOutcome = { branchId: t.branchId, updates: [], posted: [], edited: [], error: null };
    try {
      const groups = new Map<number, ServiceWithReadings[]>();
      for (const id of await servicesLive(t.branchId, now - POST_WINDOW_MS)) {
        const group = await groupOf(t.branchId, id, now);
        // A group with a report out is kept up to date by edits, not by updates.
        if (group.length === 0 || (await postedAmong(group.map((m) => m.service.id))).length > 0) continue;
        if (!groups.has(groupLead(group).service.id)) groups.set(groupLead(group).service.id, group);
      }
      for (const [leadId, group] of groups) {
        const marks = group.filter((m) => m.service.endedAt === null).map((m) => updateMark(m, now));
        const mark = marks.reduce<number | null>((best, m) => (m !== null && (best === null || m > best) ? m : best), null);
        if (mark === null || !(await claimUpdate(leadId, mark))) continue;
        const sent = await bot.send(t.chatId, messageFor(group, t.branchName, now, SO_FAR));
        if (sent.ok) {
          outcome.updates.push(leadId);
        } else {
          await releaseUpdate(leadId, mark);
          outcome.error = sent.description;
        }
      }
      // Ended services, and open ones in the window: an open YouTube member that has gone unseen counts as ended, so its group can be due without any member having ended.
      const since = Math.max(now - POST_WINDOW_MS, t.linkedAt);
      const candidates = [...(await reportsDue(t.branchId, since)), ...(await servicesLive(t.branchId, since))];
      const tried = new Set<number>();
      for (const candidate of candidates) {
        const group = await groupOf(t.branchId, candidate, now);
        if (group.length === 0) continue;
        const id = groupLead(group).service.id;
        if (tried.has(id)) continue;
        tried.add(id);
        if ((await postedAmong(group.map((m) => m.service.id))).length > 0) continue;
        if (group.some((m) => holdsReport(m, now)) || group.every((m) => m.readings.length === 0)) continue;
        if (!(await claimReport(id, now))) continue;
        const html = messageFor(group, t.branchName, now);
        const sent = await bot.send(t.chatId, html);
        if (sent.ok) {
          await markPosted(id, t.chatId, sent.result, html);
          outcome.posted.push(id);
        } else {
          await releaseReport(id);
          outcome.error = sent.description;
        }
      }
      for (const p of await reportsPosted(t.branchId, now - EDIT_WINDOW_MS)) {
        const group = await groupOf(t.branchId, p.id, now);
        if (group.length === 0) continue;
        // The group's message is the first posted member's; any other posted member is left alone.
        const [owner] = await postedAmong(group.map((m) => m.service.id));
        if (!owner || owner.id !== p.id) continue;
        const html = messageFor(group, t.branchName, now);
        if (html === p.text) continue;
        const edited = await bot.edit(p.chatId, p.messageId, html);
        if (edited.ok) {
          await markEdited(p.id, html);
          outcome.edited.push(p.id);
        } else {
          outcome.error = edited.description;
        }
      }
    } catch (e) {
      outcome.error = e instanceof Error ? e.message : String(e);
    }
    if (outcome.error !== null) await setTelegramError(t.branchId, outcome.error);
    else if (outcome.updates.length > 0 || outcome.posted.length > 0 || outcome.edited.length > 0) await setTelegramError(t.branchId, null);
    outcomes.push(outcome);
  }
  return outcomes;
}

/**
 * Sends one service's report now, from its page: a report wanted again, or one
 * for a service that ended before Telegram was connected. The new message is
 * the one kept up to date from then on.
 */
export async function sendReportNow(branchId: number, branchName: string, chatId: string, serviceId: number, now: number = Date.now(), bot: Bot = realBot): Promise<"gone" | "empty" | BotResult<number>> {
  const group = await groupOf(branchId, serviceId, now);
  if (group.length === 0) return "gone";
  if (group.every((m) => m.readings.length === 0)) return "empty";
  const html = messageFor(group, branchName, now);
  const sent = await bot.send(chatId, html);
  if (sent.ok) {
    await markPosted(groupLead(group).service.id, chatId, sent.result, html);
    await setTelegramError(branchId, null);
  }
  return sent;
}

/**
 * Sends a YouTube service's engagement report now, for the team to forward. The
 * video's views and likes are refreshed first (a failed refresh keeps the stored
 * ones). It is not tracked for edits: it is a one-off, sent when the operator
 * has typed the watch time and new subscribers.
 */
export async function sendEngagementNow(
  branchId: number,
  branchName: string,
  heading: string | null,
  chatId: string,
  serviceId: number,
  now: number = Date.now(),
  bot: Bot = realBot,
  byId: (ids: string[]) => Promise<YouTubeResult<YouTubeVideo[]>> = fetchVideos,
): Promise<"gone" | "not-youtube" | "incomplete" | BotResult<number>> {
  const first = await findService(branchId, serviceId);
  if (!first) return "gone";
  if (first.service.platform !== "youtube") return "not-youtube";
  const videoId = await videoIdOf(branchId, serviceId);
  if (videoId !== null) {
    const found = await byId([videoId]);
    const video = found.kind === "ok" ? found.value.find((v) => v.id === videoId) : undefined;
    if (video) await refreshFigures(serviceId, video, now);
  }
  const entry = (await findService(branchId, serviceId)) ?? first;
  const group = await groupOf(branchId, serviceId, now);
  const f = entry.figures;
  if (!f || !engagementReady(f)) return "incomplete";
  const report = engagementReport({
    heading: heading ?? branchName,
    title: entry.service.title,
    startedAt: entry.service.startedAt,
    preacher: groupText(group.length > 0 ? group : [entry], "preacher"),
    views: shownViews(f)!,
    likes: shownLikes(f)!,
    watchHours: f.watchHours!,
    newSubscribers: f.newSubscribers!,
    now,
    timeZone: reportTimeZone(),
  });
  const sent = await bot.send(chatId, reportMessage(branchName, report, undefined, "YouTube engagement"));
  if (sent.ok) await setTelegramError(branchId, null);
  return sent;
}

/**
 * Looks for "Connect Telegram" codes sent to the bot and connects the chats
 * that sent them, telling each chat it worked. Only asks the bot while some
 * branch is waiting for a code. Run by the attendance page while it shows a
 * code, and by every round, so a code sent after the page closed still works.
 */
export async function collectCodes(now: number = Date.now(), send: Bot["send"] = sendHtml): Promise<number | { error: string }> {
  if (!telegramConfigured() || !(await anyCodeWaiting(now))) return 0;
  const updates = await takeUpdates();
  // Most likely a webhook set on the bot elsewhere: Telegram then refuses to hand messages over.
  if (!updates.ok) return { error: updates.description };
  const made = await applyCodes(codesIn(updates.result), now);
  for (const m of made) {
    await send(m.chatId, `<b>Connected to Lightdesk.</b>\n${escape(m.branchName)}'s Mixlr attendance will be posted here every half hour during each service, with the full report when it ends.`);
  }
  return made.length;
}

const escape = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
