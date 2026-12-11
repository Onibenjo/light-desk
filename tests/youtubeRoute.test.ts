// The YouTube routes, called directly against a temp database, with the session
// gate mocked as in attendanceRoute.test.ts and YouTube and Telegram as a stubbed fetch.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextResponse } from "next/server";
import type { AttendanceList, ServiceDetail } from "../src/lib/attendanceView";

const session = { role: "admin" as "admin" | "church" | null };

vi.mock("../src/lib/sessionGate", () => ({
  gate: async (adminDenied?: string) => {
    if (session.role === null) return NextResponse.json({ error: "locked" }, { status: 401 });
    if (adminDenied && session.role !== "admin") return NextResponse.json({ error: adminDenied }, { status: 403 });
    return { branchId: 1, role: session.role, pinVersion: 1, branch: { id: 1, name: "CLC Ilorin" } };
  },
}));

type GlobalWithClient = { __ldClient?: { close?: () => unknown } };

let dir: string;
let channelRoute: typeof import("../src/app/api/attendance/youtube-channel/route");
let headingRoute: typeof import("../src/app/api/attendance/report-heading/route");
let engagement: typeof import("../src/app/api/attendance/[id]/engagement/route");
let one: typeof import("../src/app/api/attendance/[id]/route");
let list: typeof import("../src/app/api/attendance/route");
let attendance: typeof import("../src/db/attendance");
let telegramDb: typeof import("../src/db/telegram");

const at = (hhmm: string) => Date.parse(`2026-11-11T${hhmm}:00.000Z`);
const put = (body: unknown) => new Request("http://x", { method: "PUT", body: JSON.stringify(body) });
const patch = (body: unknown) => new Request("http://x", { method: "PATCH", body: JSON.stringify(body) });
const ctx = (id: number | string) => ({ params: Promise.resolve({ id: String(id) }) });
const channelDoc = { items: [{ id: "UC" + "a".repeat(22), snippet: { title: "CLC Ilorin" }, contentDetails: { relatedPlaylists: { uploads: "UU" + "a".repeat(22) } } }] };
const videoDoc = (views: string) => ({
  items: [{ id: "vid1", snippet: { title: "Sunday Service" }, liveStreamingDetails: { actualStartTime: "2026-11-11T16:24:00Z" }, statistics: { viewCount: views, likeCount: "7" } }],
});

/** YouTube answers with `youtube` (a status and body), Telegram with success; returns what Telegram was sent. */
function stubNetwork(youtube: { status: number; body: unknown } = { status: 200, body: channelDoc }) {
  const telegram: string[] = [];
  const youtubeCalls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.includes("googleapis") || url.includes("youtube")) {
      youtubeCalls.push(url);
      return Response.json(youtube.body, { status: youtube.status });
    }
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (typeof body.text === "string") telegram.push(body.text);
    return Response.json({ ok: true, result: { message_id: 55 } });
  });
  return { telegram, youtubeCalls };
}

async function youtubeService(): Promise<number> {
  const [r] = await attendance.recordYouTube(1, [{ id: "vid1", title: "Sunday Service", live: true, startedAt: at("16:24"), viewers: 50, views: 100, likes: 5 }], at("16:25"));
  await attendance.recordYouTube(1, [], at("16:40"));
  return r.serviceId;
}

async function mixlrService(): Promise<number> {
  const r = await attendance.recordSnapshot(1, { live: true, broadcast: { uid: "u", title: "Midweek", listeners: 30, startedAt: at("16:24") }, event: null }, at("16:25"));
  return r.kind === "live" ? r.serviceId : 0;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "lightdesk-youtube-route-"));
  process.env.TURSO_DATABASE_URL = `file:${join(dir, "test.db")}`;
  process.env.YOUTUBE_API_KEY = "test-key";
  process.env.TELEGRAM_BOT_TOKEN = "123:test-token";
  delete process.env.YOUTUBE_API_BASE;
  delete process.env.TURSO_AUTH_TOKEN;
  delete (globalThis as GlobalWithClient).__ldClient;
  session.role = "admin";
  vi.resetModules();
  const { ensureSchema } = await import("../src/db");
  channelRoute = await import("../src/app/api/attendance/youtube-channel/route");
  headingRoute = await import("../src/app/api/attendance/report-heading/route");
  engagement = await import("../src/app/api/attendance/[id]/engagement/route");
  one = await import("../src/app/api/attendance/[id]/route");
  list = await import("../src/app/api/attendance/route");
  attendance = await import("../src/db/attendance");
  telegramDb = await import("../src/db/telegram");
  await ensureSchema();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.YOUTUBE_API_KEY;
  delete process.env.TELEGRAM_BOT_TOKEN;
  (globalThis as GlobalWithClient).__ldClient?.close?.();
  delete (globalThis as GlobalWithClient).__ldClient;
  rmSync(dir, { recursive: true, force: true });
});

describe("PUT /api/attendance/youtube-channel", () => {
  it("saves a channel YouTube knows, and clears it with an empty value", async () => {
    stubNetwork();
    const res = await channelRoute.PUT(put({ channel: "@CitizensofLightChurch" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, channel: { id: "UC" + "a".repeat(22), title: "CLC Ilorin" } });
    expect((await attendance.getYouTubeChannel(1))?.title).toBe("CLC Ilorin");
    const listed = (await (await list.GET()).json()) as AttendanceList;
    expect(listed.youtube).toEqual({ configured: true, channel: { id: "UC" + "a".repeat(22), title: "CLC Ilorin" }, error: null, quotaUntil: null });

    const cleared = await channelRoute.PUT(put({ channel: "" }));
    expect(await cleared.json()).toEqual({ ok: true, channel: null });
    expect(await attendance.getYouTubeChannel(1)).toBeNull();
  });

  it("refuses without a server key", async () => {
    delete process.env.YOUTUBE_API_KEY;
    const res = await channelRoute.PUT(put({ channel: "@x" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Set YOUTUBE_API_KEY on the server to record YouTube");
  });

  it("refuses an address it can't read", async () => {
    stubNetwork();
    const res = await channelRoute.PUT(put({ channel: "not a channel!" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Enter the channel's link or @handle, like @CitizensofLightChurch");
  });

  it("says when YouTube has no such channel, and saves nothing", async () => {
    stubNetwork({ status: 200, body: { items: [] } });
    const res = await channelRoute.PUT(put({ channel: "@nobody" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("YouTube has no channel at that address");
    expect(await attendance.getYouTubeChannel(1)).toBeNull();
  });

  it.each([
    ["quota", 403, { error: { errors: [{ reason: "quotaExceeded" }] } }],
    ["unreachable", 500, {}],
  ])("is a 502 when YouTube is %s", async (_n, status, body) => {
    stubNetwork({ status, body });
    const res = await channelRoute.PUT(put({ channel: "@x" }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Couldn't reach YouTube — try again in a minute");
    expect(await attendance.getYouTubeChannel(1)).toBeNull();
  });

  it("is admin only, and locked without a PIN", async () => {
    session.role = "church";
    expect((await channelRoute.PUT(put({ channel: "@x" }))).status).toBe(403);
    session.role = null;
    expect((await channelRoute.PUT(put({ channel: "@x" }))).status).toBe(401);
  });
});

describe("PUT /api/attendance/report-heading", () => {
  it("trims and saves, and an empty heading means none", async () => {
    expect((await headingRoute.PUT(put({ heading: "  CLC Ilorin Online  " }))).status).toBe(200);
    expect(await attendance.getReportHeading(1)).toBe("CLC Ilorin Online");
    const listed = (await (await list.GET()).json()) as AttendanceList;
    expect(listed.reportHeading).toBe("CLC Ilorin Online");
    await headingRoute.PUT(put({ heading: "   " }));
    expect(await attendance.getReportHeading(1)).toBeNull();
  });

  it("refuses more than 60 characters", async () => {
    const res = await headingRoute.PUT(put({ heading: "x".repeat(61) }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Keep the heading under 60 characters");
    expect((await headingRoute.PUT(put({ heading: "x".repeat(60) }))).status).toBe(200);
  });

  it("is admin only, and locked without a PIN", async () => {
    session.role = "church";
    expect((await headingRoute.PUT(put({ heading: "a" }))).status).toBe(403);
    session.role = null;
    expect((await headingRoute.PUT(put({ heading: "a" }))).status).toBe(401);
  });
});

describe("PATCH /api/attendance/:id typed fields", () => {
  it("saves a watch time and counts, and clears with null", async () => {
    const id = await youtubeService();
    const res = await one.PATCH(patch({ watchHours: 654.2, newSubscribers: 12, viewsTyped: 0, preacher: "  Pastor A ", downtime: "" }), ctx(id));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.service).toMatchObject({ preacher: "Pastor A", downtime: null });
    expect(body.figures).toMatchObject({ watchHours: 654.2, newSubscribers: 12, viewsTyped: 0 });
    await one.PATCH(patch({ watchHours: 0 }), ctx(id));
    expect((await attendance.findService(1, id))?.figures?.watchHours).toBe(0);
    await one.PATCH(patch({ watchHours: null }), ctx(id));
    expect((await attendance.findService(1, id))?.figures?.watchHours).toBeNull();
  });

  it.each([["654,2"], [-1], [12.34], ["abc"], ["654.2"], [true], [1e300], [1_000_000.1]])("refuses watch time %j and saves nothing", async (bad) => {
    const id = await youtubeService();
    const res = await one.PATCH(patch({ watchHours: bad, newSubscribers: 9, preacher: "Pastor A" }), ctx(id));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Watch time is hours, like 654.2");
    const saved = await attendance.findService(1, id);
    expect(saved?.figures?.newSubscribers).toBeNull();
    expect(saved?.service.preacher).toBeNull();
  });

  it.each(["newSubscribers", "viewsTyped", "likesTyped"])("refuses a %s that is not a whole number", async (field) => {
    const id = await youtubeService();
    for (const bad of [1.5, -1, "5", "abc", 1e300]) {
      const res = await one.PATCH(patch({ [field]: bad }), ctx(id));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("Enter a whole number");
    }
  });

  it("refuses text over 120 characters", async () => {
    const id = await youtubeService();
    for (const field of ["preacher", "downtime"]) {
      const res = await one.PATCH(patch({ [field]: "x".repeat(121) }), ctx(id));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("Keep it under 120 characters");
    }
    expect((await one.PATCH(patch({ preacher: "x".repeat(120) }), ctx(id))).status).toBe(200);
  });

  it("refuses figures on a Mixlr service, but takes its preacher and downtime", async () => {
    const id = await mixlrService();
    const res = await one.PATCH(patch({ watchHours: 5 }), ctx(id));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Only a YouTube service has these figures");
    expect((await one.PATCH(patch({ preacher: "Pastor A", downtime: "10 minutes lost" }), ctx(id))).status).toBe(200);
    expect((await attendance.findService(1, id))?.service).toMatchObject({ preacher: "Pastor A", downtime: "10 minutes lost" });
  });

  it("refuses a body that changes the service order and the figures together", async () => {
    const id = await youtubeService();
    const res = await one.PATCH(patch({ setlistId: null, watchHours: 5 }), ctx(id));
    expect(res.status).toBe(400);
    expect((await attendance.findService(1, id))?.figures?.watchHours).toBeNull();
  });

  it("is a 404 for a service that is gone, and locked without a PIN", async () => {
    expect((await one.PATCH(patch({ watchHours: 5 }), ctx(9999))).status).toBe(404);
    session.role = null;
    expect((await one.PATCH(patch({ watchHours: 5 }), ctx(1))).status).toBe(401);
  });
});

describe("GET /api/attendance/:id for a group", () => {
  it("gives a YouTube service's figures and its partners", async () => {
    const mixlr = await mixlrService();
    await attendance.recordSnapshot(1, { live: false, broadcast: null, event: null }, at("16:40"));
    const yt = await youtubeService();
    const order = await (await import("../src/db/setlists")).createSetlist(1, "Sunday");
    await attendance.linkSetlist(1, mixlr, order.id);
    await attendance.linkSetlist(1, yt, order.id);
    const body = (await (await one.GET(new Request("http://x"), ctx(yt))).json()) as ServiceDetail;
    expect(body.figures).toMatchObject({ views: 100, likes: 5 });
    expect(body.reportHeading).toBeNull();
    expect(body.partners.map((p) => p.service.id)).toEqual([mixlr]);
    expect(body.partners[0]).toMatchObject({ figures: null });
    expect(body.partners[0].marks).toBeDefined();
    const alone = (await (await one.GET(new Request("http://x"), ctx(mixlr))).json()) as ServiceDetail;
    expect(alone.figures).toBeNull();
    expect(alone.partners.map((p) => p.service.id)).toEqual([yt]);
  });
});

describe("GET /api/attendance/:id/engagement", () => {
  it("refreshes the figures with one videos call", async () => {
    const id = await youtubeService();
    const { youtubeCalls } = stubNetwork({ status: 200, body: videoDoc("250") });
    const res = await engagement.GET(new Request("http://x"), ctx(id));
    const body = await res.json();
    expect(body.figures).toMatchObject({ views: 250, likes: 7 });
    expect(body.stale).toBeUndefined();
    expect(youtubeCalls).toHaveLength(1);
    expect(youtubeCalls[0]).toContain("/videos?");
  });

  it("returns the stored figures as stale when YouTube can't be reached", async () => {
    const id = await youtubeService();
    stubNetwork({ status: 500, body: {} });
    const body = await (await engagement.GET(new Request("http://x"), ctx(id))).json();
    expect(body).toMatchObject({ stale: true, figures: { views: 100, likes: 5 } });
  });

  it("is a 404 for a gone service, a 400 for a Mixlr one, and locked without a PIN", async () => {
    stubNetwork();
    expect((await engagement.GET(new Request("http://x"), ctx(9999))).status).toBe(404);
    expect((await engagement.GET(new Request("http://x"), ctx(await mixlrService()))).status).toBe(400);
    session.role = null;
    expect((await engagement.GET(new Request("http://x"), ctx(1))).status).toBe(401);
  });
});

describe("POST /api/attendance/:id/engagement", () => {
  const connect = () => telegramDb.startLink(1, "ABCDEFGH", Date.now()).then(() => telegramDb.applyCodes([{ code: "ABCDEFGH", chatId: "-100", chatTitle: "Media team" }], Date.now()));

  it("says there is no chat when none is connected", async () => {
    stubNetwork();
    const res = await engagement.POST(new Request("http://x", { method: "POST" }), ctx(await youtubeService()));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("No Telegram chat is connected — connect one on the Attendance page");
  });

  it("asks for the typed figures first, then sends the report", async () => {
    const id = await youtubeService();
    await connect();
    const { telegram } = stubNetwork({ status: 200, body: videoDoc("250") });
    const early = await engagement.POST(new Request("http://x", { method: "POST" }), ctx(id));
    expect(early.status).toBe(400);
    expect((await early.json()).error).toBe("Type the watch time and new subscribers first");
    expect(telegram).toEqual([]);

    await one.PATCH(patch({ watchHours: 654.2, newSubscribers: 12 }), ctx(id));
    const res = await engagement.POST(new Request("http://x", { method: "POST" }), ctx(id));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, chat: "Media team" });
    expect(telegram).toHaveLength(1);
    expect(telegram[0]).toContain("654.2");
  });

  it("is a 404 for a gone service, and locked without a PIN", async () => {
    await connect();
    stubNetwork();
    expect((await engagement.POST(new Request("http://x", { method: "POST" }), ctx(9999))).status).toBe(404);
    session.role = null;
    expect((await engagement.POST(new Request("http://x", { method: "POST" }), ctx(1))).status).toBe(401);
  });
});

describe("another branch's services", () => {
  async function otherBranchService(): Promise<number> {
    const branches = await import("../src/db/branches");
    const other = await branches.createBranch({ name: "CLC Lagos", churchPin: "lagos-church-1", adminPin: null });
    if (typeof other === "string") throw new Error(other);
    const [r] = await attendance.recordYouTube(other.id, [{ id: "vid2", title: "Lagos Service", live: true, startedAt: at("16:24"), viewers: 9, views: 1, likes: 1 }], at("16:25"));
    await attendance.recordYouTube(other.id, [], at("16:40"));
    return r.serviceId;
  }

  it("is not readable or writable through the routes", async () => {
    const id = await otherBranchService();
    stubNetwork({ status: 200, body: videoDoc("250") });
    const req = () => new Request("http://x", { method: "POST" });
    expect((await one.PATCH(patch({ watchHours: 5 }), ctx(id))).status).toBe(404);
    expect((await one.GET(new Request("http://x"), ctx(id))).status).toBe(404);
    expect((await engagement.GET(req(), ctx(id))).status).toBe(404);
    await telegramDb.startLink(1, "ABCDEFGH", Date.now());
    await telegramDb.applyCodes([{ code: "ABCDEFGH", chatId: "-100", chatTitle: "Media team" }], Date.now());
    expect((await engagement.POST(req(), ctx(id))).status).toBe(404);
    expect((await attendance.findService(2, id))?.figures?.watchHours).toBeNull();
  });

  it("never appears among a branch's partners", async () => {
    const other = await otherBranchService();
    const mixlr = await mixlrService();
    const order = await (await import("../src/db/setlists")).createSetlist(1, "Sunday");
    await attendance.linkSetlist(1, mixlr, order.id);
    const body = (await (await one.GET(new Request("http://x"), ctx(mixlr))).json()) as ServiceDetail;
    expect(body.partners.map((p) => p.service.id)).not.toContain(other);
    expect(body.partners).toEqual([]);
  });
});
