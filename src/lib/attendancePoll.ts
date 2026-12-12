import { ensureSchema } from "@/db";
import {
  branchesWithChannel,
  branchesWithYouTube,
  endOpenServices,
  recordSnapshot,
  recordYouTube,
  refreshFigures,
  setYouTubeState,
  youtubeToRefresh,
  type Recorded,
  type RecordedVideo,
} from "@/db/attendance";
import { POLL_MS, slotOf, YOUTUBE_POLL_MS } from "./attendance";
import { fetchChannel, type MixlrResult } from "./mixlr";
import { fetchLatestVideos, fetchVideos, nextPacificMidnight, youtubeKey, type YouTubeResult, type YouTubeVideo } from "./youtube";
import { collectCodes, deliverReports, type Bot } from "./attendanceTelegram";

/** What one poll did for one branch. Returned by the tick route, so a cron log shows it. */
export type PollOutcome = { branchId: number; channel: string } & (Recorded | { kind: "not-found" } | { kind: "unreachable"; reason: string } | { kind: "failed"; reason: string });

/** The two YouTube questions a round asks; tests pass a fake. */
export interface YouTubeLook {
  latest: (uploads: string) => Promise<YouTubeResult<YouTubeVideo[]>>;
  byId: (ids: string[]) => Promise<YouTubeResult<YouTubeVideo[]>>;
}

/** What one poll did for one branch's YouTube channel. */
export type YouTubeOutcome = { branchId: number; platform: "youtube" } & (
  | { kind: "recorded"; videos: RecordedVideo[] }
  | { kind: "quota"; until: number }
  | { kind: "unreachable"; reason: string }
  | { kind: "failed"; reason: string }
  | { kind: "skipped"; until: number }
);

/**
 * Reads each branch's YouTube channel, one after another so that a quota
 * answer stops the calls for the rest of the round. Nothing is thrown.
 */
async function pollYouTube(now: number, look: YouTubeLook): Promise<YouTubeOutcome[]> {
  if (!youtubeKey()) return [];
  const outcomes: YouTubeOutcome[] = [];
  let pausedUntil: number | null = null;
  for (const { branchId, uploads, quotaUntil } of await branchesWithYouTube()) {
    const until = pausedUntil ?? (quotaUntil !== null && quotaUntil > now ? quotaUntil : null);
    if (until !== null) {
      outcomes.push({ branchId, platform: "youtube", kind: "skipped", until });
      continue;
    }
    try {
      const quota = async (): Promise<YouTubeOutcome> => {
        pausedUntil = nextPacificMidnight(now);
        await setYouTubeState("all", { quotaUntil: pausedUntil });
        return {
          branchId,
          platform: "youtube",
          kind: "quota",
          until: pausedUntil,
        };
      };
      const latest = await look.latest(uploads);
      if (latest.kind === "quota") {
        outcomes.push(await quota());
        continue;
      }
      if (latest.kind !== "ok") {
        const reason = latest.kind === "unreachable" ? latest.reason : "the channel's uploads were not found on YouTube";
        await setYouTubeState(branchId, { error: reason });
        outcomes.push(latest.kind === "unreachable" ? { branchId, platform: "youtube", kind: "unreachable", reason } : { branchId, platform: "youtube", kind: "failed", reason });
        continue;
      }
      const videos = await recordYouTube(branchId, latest.value, now);
      let error: string | null = null;
      const refresh = await youtubeToRefresh(branchId, now);
      if (refresh.length > 0) {
        const ids = refresh.map((r) => r.videoId);
        const fresh = await look.byId(ids);
        if (fresh.kind === "quota") {
          outcomes.push(await quota());
          continue;
        }
        if (fresh.kind === "unreachable") error = fresh.reason;
        else if (fresh.kind === "ok") {
          for (const v of fresh.value) {
            for (const r of refresh.filter((x) => x.videoId === v.id)) await refreshFigures(r.serviceId, v, now);
          }
        }
      }
      await setYouTubeState(branchId, error === null ? { error: null, quotaUntil: null } : { error });
      outcomes.push({
        branchId,
        platform: "youtube",
        kind: "recorded",
        videos,
      });
    } catch (e) {
      outcomes.push({
        branchId,
        platform: "youtube",
        kind: "failed",
        reason: e instanceof Error ? e.message : String(e),
      });
    }
  }
  return outcomes;
}

/** YouTube is read on the rounds at :00, :05, :10…, not every minute: see YOUTUBE_POLL_MS. */
export function youtubeRound(now: number): boolean {
  return slotOf(now) % YOUTUBE_POLL_MS === 0;
}

/**
 * One round: look at every branch's Mixlr channel and write down what is
 * there, and every fifth round YouTube too. Run every minute by the timer
 * below, or by a scheduler calling POST /api/attendance/tick where no process
 * stays up to hold a timer.
 *
 * One branch failing (its channel renamed, Mixlr timing out, the database
 * refusing a write) never stops the others, and nothing is thrown: there is
 * nobody to catch it. When Mixlr cannot be reached the branch's open service
 * is left open — "couldn't look" is not "off air", and the next round a
 * minute on settles it.
 */
export async function pollAttendance(
  now: number = Date.now(),
  look: (channel: string) => Promise<MixlrResult> = fetchChannel,
  bot?: Bot,
  youtube: YouTubeLook = { latest: fetchLatestVideos, byId: fetchVideos },
): Promise<(PollOutcome | YouTubeOutcome)[]> {
  await ensureSchema();
  const targets = await branchesWithChannel();
  const outcomes = await Promise.all(
    targets.map(async ({ branchId, channel }): Promise<PollOutcome> => {
      try {
        const result = await look(channel);
        // Not found is Mixlr's answer, not a failure to ask: the channel is not on air, so nothing of it is either.
        if (result.kind === "not-found") await endOpenServices(branchId);
        if (result.kind !== "ok") return { branchId, channel, ...result };
        return { branchId, channel, ...(await recordSnapshot(branchId, result.snapshot, now)) };
      } catch (e) {
        return { branchId, channel, kind: "failed", reason: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
  let youtubeOutcomes: YouTubeOutcome[] = [];
  try {
    if (youtubeRound(now)) youtubeOutcomes = await pollYouTube(now, youtube);
  } catch (e) {
    console.error("[attendance] YouTube:", e);
  }
  await sendToTelegram(now, bot);
  return [...outcomes, ...youtubeOutcomes];
}

/**
 * After the readings: connect any chat that sent its code, then post the
 * reports of services that just ended. After, not before, so a service that
 * went off air this round is reported this round. Telegram trouble is logged
 * and shown on /attendance; it never fails the round.
 */
async function sendToTelegram(now: number, bot?: Bot): Promise<void> {
  try {
    const linked = await collectCodes(now, bot?.send);
    if (typeof linked === "object") console.error(`[attendance] Telegram, reading the bot's messages: ${linked.error}`);
    for (const d of await deliverReports(now, bot)) {
      if (d.error) console.error(`[attendance] Telegram, branch ${d.branchId}: ${d.error}`);
      else if (d.posted.length > 0) console.log(`[attendance] Telegram, branch ${d.branchId}: posted the report for service ${d.posted.join(", ")}`);
    }
  } catch (e) {
    console.error("[attendance] Telegram:", e);
  }
}

const globalForTimer = globalThis as unknown as { __ldAttendanceTimer?: ReturnType<typeof setTimeout>; __ldAttendanceLoop?: number };

/** Milliseconds from `now` to the next whole minute. A hair past it, so a timer that fires a millisecond early still lands in the right slot. */
export function untilNextPoll(now: number): number {
  return POLL_MS - (now % POLL_MS) + 250;
}

/**
 * Starts the one-minute round inside the server process (called once from
 * src/instrumentation.ts). Rounds are on the clock, not a minute after boot,
 * so the 6:00 and 6:30 readings are taken at 6:00 and 6:30.
 *
 * Each round schedules the next only after it finishes, so a slow round can
 * never overlap itself. The timer is unref'd: it must not keep a process alive
 * that is otherwise ready to exit. Kept on globalThis so a dev-server reload
 * replaces the timer rather than adding a second one.
 */
export function startAttendanceTimer(): void {
  clearTimeout(globalForTimer.__ldAttendanceTimer);
  // A round already running when the timer is restarted must not schedule another once it finishes, or two loops run.
  const loop = (globalForTimer.__ldAttendanceLoop ?? 0) + 1;
  globalForTimer.__ldAttendanceLoop = loop;
  const schedule = () => {
    if (globalForTimer.__ldAttendanceLoop !== loop) return;
    const timer = setTimeout(() => {
      void pollAttendance()
        .then((outcomes) => {
          // Trouble is logged; the routine (live, off air) is not, or the log is two lines a minute forever.
          for (const o of outcomes) {
            if ("platform" in o) {
              if (o.kind === "unreachable" || o.kind === "failed") console.error(`[attendance] YouTube, branch ${o.branchId}: ${o.reason}`);
              else if (o.kind === "quota") console.error(`[attendance] YouTube's daily allowance is used up; paused until ${new Date(o.until).toISOString()}`);
              continue;
            }
            if (o.kind === "not-found") console.error(`[attendance] Mixlr has no channel "${o.channel}" (branch ${o.branchId})`);
            else if (o.kind === "unreachable" || o.kind === "failed") console.error(`[attendance] branch ${o.branchId} (${o.channel}): ${o.reason}`);
            else if (o.kind === "live" && o.started) console.log(`[attendance] branch ${o.branchId} (${o.channel}) is live; recording service ${o.serviceId}`);
          }
        })
        .catch((e) => console.error("[attendance] poll failed:", e))
        .finally(schedule);
    }, untilNextPoll(Date.now()));
    timer.unref?.();
    globalForTimer.__ldAttendanceTimer = timer;
  };
  schedule();
}
