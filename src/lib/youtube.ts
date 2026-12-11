/**
 * Reading a YouTube channel's live streams through the YouTube Data API.
 *
 * Only the three calls that cost one quota unit each are used: `channels.list`,
 * `playlistItems.list` and `videos.list`. `search.list` costs 100 and is never
 * called. Like the Mixlr reader, nothing here throws: whatever goes wrong comes
 * back as a result the poller can act on, and the parsers trust no field's type.
 */

const DEFAULT_API = "https://www.googleapis.com/youtube/v3/";
const TIMEOUT_MS = 10_000;

export type ChannelRef = { handle: string } | { id: string };

export interface YouTubeChannel {
  id: string;
  title: string;
  /** The id of the playlist of the channel's uploads, live streams included. */
  uploads: string;
}

export interface YouTubeVideo {
  id: string;
  title: string;
  live: boolean;
  startedAt: number | null;
  /** People watching right now. Null when YouTube leaves the count out. */
  viewers: number | null;
  views: number | null;
  likes: number | null;
}

export type YouTubeResult<T> = { kind: "ok"; value: T } | { kind: "not-found" } | { kind: "quota" } | { kind: "unreachable"; reason: string };

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const items = (json: unknown): Rec[] => (isRec(json) && Array.isArray(json.items) ? json.items.filter(isRec) : []);
const rec = (v: unknown): Rec => (isRec(v) ? v : {});

/** YouTube sends counts as strings of digits. */
function count(v: unknown): number | null {
  return typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null;
}

/** The API key, or null when it is unset or blank. */
export function youtubeKey(): string | null {
  return process.env.YOUTUBE_API_KEY?.trim() || null;
}

const HANDLE = /^@?([A-Za-z0-9._-]{1,100})$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;

/**
 * The channel out of whatever was typed or pasted: `@handle`, a youtube.com
 * address to a handle or to `/channel/UC…`, or a bare channel id. Null otherwise.
 */
export function cleanYouTubeChannel(raw: string): ChannelRef | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (CHANNEL_ID.test(value)) return { id: value };
  const url = /^(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/(.*)$/i.exec(value);
  if (url) {
    const path = url[1].split(/[?#]/)[0];
    const byHandle = /^@([A-Za-z0-9._-]{1,100})(?:\/.*)?$/.exec(path);
    if (byHandle) return { handle: byHandle[1] };
    const byId = /^channel\/(UC[A-Za-z0-9_-]{22})(?:\/.*)?$/.exec(path);
    return byId ? { id: byId[1] } : null;
  }
  const bare = value.startsWith("@") ? HANDLE.exec(value) : null;
  return bare ? { handle: bare[1] } : null;
}

export function parseChannel(json: unknown): YouTubeChannel | null {
  const item = items(json)[0];
  if (!item) return null;
  const id = text(item.id);
  const title = text(rec(item.snippet).title);
  const uploads = text(rec(rec(item.contentDetails).relatedPlaylists).uploads);
  return id && title && uploads ? { id, title, uploads } : null;
}

export function parseUploads(json: unknown): string[] {
  return items(json).flatMap((i) => {
    const id = text(rec(i.contentDetails).videoId);
    return id ? [id] : [];
  });
}

export function parseVideos(json: unknown): YouTubeVideo[] {
  return items(json).flatMap((item) => {
    const id = text(item.id);
    if (!id || !isRec(item.snippet)) return [];
    const started = typeof rec(item.liveStreamingDetails).actualStartTime === "string" ? Date.parse(rec(item.liveStreamingDetails).actualStartTime as string) : NaN;
    return [
      {
        id,
        title: text(item.snippet.title) ?? "Untitled video",
        live: item.snippet.liveBroadcastContent === "live",
        startedAt: Number.isFinite(started) ? started : null,
        viewers: count(rec(item.liveStreamingDetails).concurrentViewers),
        views: count(rec(item.statistics).viewCount),
        likes: count(rec(item.statistics).likeCount),
      },
    ];
  });
}

type Fetched = { kind: "ok"; body: unknown } | { kind: "quota" } | { kind: "unreachable"; reason: string };

/** One keyed GET against the API. Never throws. */
async function call(endpoint: string, params: Record<string, string>): Promise<Fetched> {
  const key = youtubeKey();
  if (!key) return { kind: "unreachable", reason: "YOUTUBE_API_KEY is not set" };
  const base = process.env.YOUTUBE_API_BASE?.trim() || DEFAULT_API;
  const query = new URLSearchParams({ ...params, key });
  let res: Response;
  try {
    res = await fetch(`${base}${endpoint}?${query}`, {
      headers: { accept: "application/json", "user-agent": "Lightdesk (church attendance record)" },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    return { kind: "unreachable", reason: e instanceof Error ? e.message : "request failed" };
  }
  const body: unknown = await res.json().catch(() => null);
  if (res.status === 403) {
    const errors = isRec(body) && isRec(body.error) && Array.isArray(body.error.errors) ? body.error.errors : [];
    if (errors.some((e) => isRec(e) && (e.reason === "quotaExceeded" || e.reason === "dailyLimitExceeded"))) return { kind: "quota" };
  }
  if (!res.ok) return { kind: "unreachable", reason: `YouTube answered ${res.status}` };
  if (!isRec(body)) return { kind: "unreachable", reason: "YouTube's answer was not JSON" };
  return { kind: "ok", body };
}

export async function fetchYouTubeChannel(ref: ChannelRef): Promise<YouTubeResult<YouTubeChannel>> {
  const got = await call("channels", { part: "snippet,contentDetails", ...("handle" in ref ? { forHandle: `@${ref.handle}` } : { id: ref.id }) });
  if (got.kind !== "ok") return got;
  const channel = parseChannel(got.body);
  return channel ? { kind: "ok", value: channel } : { kind: "not-found" };
}

/** At most 50 ids. An id YouTube does not return is simply absent. */
export async function fetchVideos(ids: string[]): Promise<YouTubeResult<YouTubeVideo[]>> {
  if (ids.length === 0) return youtubeKey() ? { kind: "ok", value: [] } : { kind: "unreachable", reason: "YOUTUBE_API_KEY is not set" };
  const got = await call("videos", { part: "snippet,liveStreamingDetails,statistics", id: ids.slice(0, 50).join(",") });
  return got.kind === "ok" ? { kind: "ok", value: parseVideos(got.body) } : got;
}

/** The five newest uploads, with their live state. Two calls. */
export async function fetchLatestVideos(uploads: string): Promise<YouTubeResult<YouTubeVideo[]>> {
  const list = await call("playlistItems", { part: "contentDetails", playlistId: uploads, maxResults: "5" });
  if (list.kind !== "ok") return list;
  return fetchVideos(parseUploads(list.body));
}

const PACIFIC = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });

function pacific(ms: number) {
  const p = Object.fromEntries(PACIFIC.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute };
}

/** The next 00:00 in America/Los_Angeles, when YouTube's daily quota resets. */
export function nextPacificMidnight(now: number): number {
  const t = pacific(now);
  const wall = Date.UTC(t.y, t.m - 1, t.d + 1, 0, 0);
  // Pacific is 7 or 8 hours behind UTC; the right one is whose Pacific clock reads 00:00.
  for (const hours of [7, 8]) {
    const candidate = wall + hours * 3_600_000;
    const c = pacific(candidate);
    if (c.h === 0 && c.min === 0) return candidate;
  }
  return wall + 8 * 3_600_000;
}
