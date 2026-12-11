// The YouTube reader. Responses are small hand-made fixtures in the shape the
// Data API documents; the rest is about what happens when it says no.
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanYouTubeChannel, fetchLatestVideos, fetchVideos, fetchYouTubeChannel, nextPacificMidnight, parseChannel, parseUploads, parseVideos } from "../src/lib/youtube";

const videos = () => ({
  items: [
    {
      id: "live1",
      snippet: { title: "Sunday Service", liveBroadcastContent: "live" },
      liveStreamingDetails: { actualStartTime: "2026-12-13T08:00:00Z", concurrentViewers: "787" },
      statistics: { viewCount: "2900", likeCount: "236" },
    },
    { id: "nocount", snippet: { title: "No count", liveBroadcastContent: "live" }, liveStreamingDetails: {}, statistics: { viewCount: "5" } },
    { id: "old1", snippet: { title: "Old", liveBroadcastContent: "none" }, statistics: { viewCount: "10", likeCount: "1" } },
    { snippet: { title: "No id" } },
    { id: "nosnippet" },
  ],
});

describe("cleanYouTubeChannel", () => {
  it.each([
    ["@CitizensofLightChurch", { handle: "CitizensofLightChurch" }],
    ["https://www.youtube.com/@CitizensofLightChurch/streams", { handle: "CitizensofLightChurch" }],
    ["m.youtube.com/@CitizensofLightChurch", { handle: "CitizensofLightChurch" }],
    ["youtube.com/channel/UCabcdefghijklmnopqrstuv", { id: "UCabcdefghijklmnopqrstuv" }],
    ["UCabcdefghijklmnopqrstuv", { id: "UCabcdefghijklmnopqrstuv" }],
    ["", null],
    ["hello world", null],
    ["https://example.com/@x", null],
  ])("reads %j", (raw, want) => {
    expect(cleanYouTubeChannel(raw)).toEqual(want);
  });
});

describe("parseVideos", () => {
  it("reads a live video's viewers, views, likes and start", () => {
    const [live] = parseVideos(videos());
    expect(live).toMatchObject({ id: "live1", title: "Sunday Service", live: true, startedAt: Date.parse("2026-12-13T08:00:00Z"), viewers: 787, views: 2900, likes: 236 });
  });

  it("gives null, not zero, for what is left out, and drops items without id or snippet", () => {
    const all = parseVideos(videos());
    expect(all.map((v) => v.id)).toEqual(["live1", "nocount", "old1"]);
    expect(all[1]).toMatchObject({ live: true, viewers: null, likes: null, views: 5 });
    expect(all[2]).toMatchObject({ live: false, viewers: null, startedAt: null });
  });

  it("reads garbage as nothing", () => {
    expect(parseVideos(null)).toEqual([]);
    expect(parseVideos({ items: "x" })).toEqual([]);
  });
});

describe("parseChannel and parseUploads", () => {
  it("reads the channel and its uploads playlist", () => {
    const json = { items: [{ id: "UCx", snippet: { title: "CLC" }, contentDetails: { relatedPlaylists: { uploads: "UUx" } } }] };
    expect(parseChannel(json)).toEqual({ id: "UCx", title: "CLC", uploads: "UUx" });
    expect(parseChannel({ items: [] })).toBeNull();
    expect(parseChannel(null)).toBeNull();
  });

  it("lists video ids", () => {
    expect(parseUploads({ items: [{ contentDetails: { videoId: "a" } }, {}, { contentDetails: { videoId: "b" } }] })).toEqual(["a", "b"]);
    expect(parseUploads("x")).toEqual([]);
  });
});

describe("the fetchers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.YOUTUBE_API_KEY;
    delete process.env.YOUTUBE_API_BASE;
  });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it("fetchLatestVideos makes two keyed requests and returns the parsed videos", async () => {
    process.env.YOUTUBE_API_KEY = " k123 ";
    const fetched = vi.fn<(url: string) => Promise<Response>>(async (url) =>
      String(url).includes("/playlistItems") ? json({ items: [{ contentDetails: { videoId: "live1" } }] }) : json(videos()),
    );
    vi.stubGlobal("fetch", fetched);
    const result = await fetchLatestVideos("UUx");
    expect(fetched).toHaveBeenCalledTimes(2);
    for (const [url] of fetched.mock.calls) expect(url).toContain("key=k123");
    expect(fetched.mock.calls[0][0]).toContain("https://www.googleapis.com/youtube/v3/playlistItems?");
    expect(fetched.mock.calls[1][0]).toContain("id=live1");
    expect(result.kind === "ok" && result.value[0].viewers).toBe(787);
  });

  it("fetchYouTubeChannel looks up by handle and says not-found when there are no items", async () => {
    process.env.YOUTUBE_API_KEY = "k";
    const fetched = vi.fn<(url: string) => Promise<Response>>(async () => json({}));
    vi.stubGlobal("fetch", fetched);
    expect(await fetchYouTubeChannel({ handle: "Nope" })).toEqual({ kind: "not-found" });
    expect(fetched.mock.calls[0][0]).toContain("forHandle=%40Nope");
  });

  it("fetchVideos with no ids makes no request", async () => {
    process.env.YOUTUBE_API_KEY = "k";
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    expect(await fetchVideos([])).toEqual({ kind: "ok", value: [] });
    expect(fetched).not.toHaveBeenCalled();
  });

  it.each(["quotaExceeded", "dailyLimitExceeded"])("is quota on a 403 %s", async (reason) => {
    process.env.YOUTUBE_API_KEY = "k";
    vi.stubGlobal("fetch", async () => json({ error: { errors: [{ reason }] } }, 403));
    expect(await fetchVideos(["a"])).toEqual({ kind: "quota" });
  });

  it.each([
    ["a server error", async () => new Response("oops", { status: 500 })],
    ["another 403", async () => json({ error: { errors: [{ reason: "forbidden" }] } }, 403)],
    ["the network is down", async () => Promise.reject(new TypeError("fetch failed"))],
    ["the answer is not JSON", async () => new Response("<html>", { status: 200 })],
  ])("is unreachable on %s", async (_name, impl) => {
    process.env.YOUTUBE_API_KEY = "k";
    vi.stubGlobal("fetch", impl);
    expect((await fetchVideos(["a"])).kind).toBe("unreachable");
  });

  it("is unreachable without a key, and does not call fetch", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    expect(await fetchLatestVideos("UUx")).toEqual({ kind: "unreachable", reason: "YOUTUBE_API_KEY is not set" });
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("nextPacificMidnight", () => {
  it("is 08:00 UTC the next day in winter", () => {
    expect(nextPacificMidnight(Date.UTC(2026, 11, 13, 20, 0))).toBe(Date.UTC(2026, 11, 14, 8, 0));
  });
  it("is 07:00 UTC in summer", () => {
    expect(nextPacificMidnight(Date.UTC(2026, 6, 1, 6, 59))).toBe(Date.UTC(2026, 6, 1, 7, 0));
  });
});
