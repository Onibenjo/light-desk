// YouTube services against a real temporary file database, like attendanceDb.test.ts.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { YouTubeVideo } from "../src/lib/youtube";

type GlobalWithClient = { __ldClient?: { close?: () => unknown } };

let dir: string;
let attendance: typeof import("../src/db/attendance");
let transfer: typeof import("../src/lib/dbTransfer");

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "lightdesk-youtube-"));
  process.env.TURSO_DATABASE_URL = `file:${join(dir, "test.db")}`;
  delete process.env.TURSO_AUTH_TOKEN;
  delete (globalThis as GlobalWithClient).__ldClient;
  vi.resetModules();
  const { ensureSchema } = await import("../src/db");
  attendance = await import("../src/db/attendance");
  transfer = await import("../src/lib/dbTransfer");
  await ensureSchema();
});

afterEach(() => {
  (globalThis as GlobalWithClient).__ldClient?.close?.();
  delete (globalThis as GlobalWithClient).__ldClient;
  rmSync(dir, { recursive: true, force: true });
});

const MIN = 60_000;
const at = (hhmm: string, day = "2026-11-11") => Date.parse(`${day}T${hhmm}:00.000Z`);

function video(change: Partial<YouTubeVideo> = {}): YouTubeVideo {
  return { id: "vid1", title: "Midweek Service", live: true, startedAt: at("16:24"), viewers: 120, views: 2900, likes: 40, ...change };
}

const CHANNEL = { id: "UC1", title: "CLC Ilorin", uploads: "UU1" };

describe("recordYouTube", () => {
  it("opens a service on the first live video and adds a reading on the next round", async () => {
    const first = await attendance.recordYouTube(1, [video()], at("16:25"));
    expect(first).toEqual([{ videoId: "vid1", serviceId: expect.any(Number), viewers: 120, started: true }]);
    const second = await attendance.recordYouTube(1, [video({ viewers: 130 })], at("16:30"));
    expect(second[0]).toMatchObject({ started: false, serviceId: first[0].serviceId });

    const found = await attendance.findService(1, first[0].serviceId);
    expect(found?.service).toMatchObject({ platform: "youtube", title: "Midweek Service", endedAt: null });
    expect(found?.readings).toEqual([
      { at: at("16:25"), listeners: 120 },
      { at: at("16:30"), listeners: 130 },
    ]);
    expect(found?.figures).toMatchObject({ views: 2900, likes: 40, fetchedAt: at("16:30") });
  });

  it("stamps youtube_seen_at on every round the video is seen live", async () => {
    const [{ serviceId }] = await attendance.recordYouTube(1, [video()], at("16:25"));
    expect((await attendance.findService(1, serviceId))?.service.youtubeSeenAt).toBe(at("16:25"));
    await attendance.recordYouTube(1, [video({ viewers: null })], at("16:30"));
    expect((await attendance.findService(1, serviceId))?.service.youtubeSeenAt).toBe(at("16:30"));
    await attendance.recordYouTube(1, [], at("16:35"));
    expect((await attendance.findService(1, serviceId))?.service.youtubeSeenAt).toBe(at("16:30"));
  });

  it("stores the video under a youtube: key in the mixlr_key column", async () => {
    await attendance.recordYouTube(1, [video()], at("16:25"));
    const client = (globalThis as unknown as { __ldClient: { execute: (sql: string) => Promise<{ rows: Record<string, unknown>[] }> } }).__ldClient;
    const res = await client.execute("SELECT mixlr_key FROM services");
    expect(res.rows[0].mixlr_key).toBe("youtube:vid1");
  });

  it("ends the service at its last reading when the video is no longer live, and reopens it within three hours", async () => {
    const [{ serviceId }] = await attendance.recordYouTube(1, [video()], at("16:25"));
    await attendance.recordYouTube(1, [video({ viewers: 90 })], at("17:00"));
    await attendance.recordYouTube(1, [video({ live: false, viewers: null })], at("17:05"));
    expect((await attendance.findService(1, serviceId))?.service.endedAt).toBe(at("17:00"));

    const back = await attendance.recordYouTube(1, [video()], at("18:00"));
    expect(back[0]).toMatchObject({ serviceId, started: false });
    expect((await attendance.findService(1, serviceId))?.service.endedAt).toBeNull();
    expect(await attendance.listServices(1)).toHaveLength(1);
  });

  it("opens the service without a reading when the count is hidden", async () => {
    const [{ serviceId }] = await attendance.recordYouTube(1, [video({ viewers: null })], at("16:25"));
    const found = await attendance.findService(1, serviceId);
    expect(found?.readings).toEqual([]);
    expect(found?.service.platform).toBe("youtube");
  });

  it("records two live videos as two services", async () => {
    await attendance.recordYouTube(1, [video(), video({ id: "vid2", title: "Overflow" })], at("16:25"));
    const list = await attendance.listServices(1);
    expect(list).toHaveLength(2);
    expect(list.every((s) => s.service.endedAt === null)).toBe(true);
  });

  it("ends the open YouTube service when the channel is cleared", async () => {
    await attendance.setYouTubeChannel(1, CHANNEL);
    const [{ serviceId }] = await attendance.recordYouTube(1, [video()], at("16:25"));
    await attendance.setYouTubeChannel(1, null);
    expect((await attendance.findService(1, serviceId))?.service.endedAt).toBe(at("16:25"));
    expect(await attendance.getYouTubeChannel(1)).toBeNull();
  });
});

describe("YouTube channel and state", () => {
  it("round-trips the channel, state and heading", async () => {
    await attendance.setYouTubeChannel(1, CHANNEL);
    expect(await attendance.getYouTubeChannel(1)).toEqual(CHANNEL);
    expect(await attendance.branchesWithYouTube()).toEqual([{ branchId: 1, uploads: "UU1", quotaUntil: null }]);
    await attendance.setYouTubeState("all", { quotaUntil: 123 });
    await attendance.setYouTubeState(1, { error: "boom" });
    expect(await attendance.getYouTubeState(1)).toEqual({ error: "boom", quotaUntil: 123 });
    await attendance.setReportHeading(1, "CLC Ilorin Report");
    expect(await attendance.getReportHeading(1)).toBe("CLC Ilorin Report");
  });
});

describe("figures", () => {
  it("lists ended services within 24 hours for refreshing, and keeps old values when a new one is null", async () => {
    const [{ serviceId }] = await attendance.recordYouTube(1, [video()], at("16:25"));
    expect(await attendance.youtubeToRefresh(1, at("17:00"))).toEqual([]);
    await attendance.recordYouTube(1, [], at("17:00"));
    expect(await attendance.youtubeToRefresh(1, at("17:00") + 23 * 60 * MIN)).toEqual([{ serviceId, videoId: "vid1" }]);
    expect(await attendance.youtubeToRefresh(1, at("17:00") + 25 * 60 * MIN)).toEqual([]);

    await attendance.refreshFigures(serviceId, video({ views: null, likes: 55 }), at("20:00"));
    expect((await attendance.findService(1, serviceId))?.figures).toMatchObject({ views: 2900, likes: 55, fetchedAt: at("20:00") });
  });

  it("saves typed figures on a YouTube service and refuses them on a Mixlr one", async () => {
    const [{ serviceId }] = await attendance.recordYouTube(1, [video()], at("16:25"));
    const saved = await attendance.saveTyped(1, serviceId, { watchHours: 654.2, preacher: "Pastor A" });
    expect(saved).not.toBe("gone");
    expect(saved).not.toBe("not-youtube");
    if (typeof saved === "string") return;
    expect(saved.figures).toMatchObject({ watchHours: 654.2, views: 2900 });
    expect(saved.service.preacher).toBe("Pastor A");

    const { recordSnapshot } = attendance;
    await recordSnapshot(
      1,
      { live: true, broadcast: { uid: "u", title: "Mix", listeners: 5, startedAt: at("16:24") }, event: null },
      at("16:25"),
    );
    const mixlr = (await attendance.listServices(1)).find((s) => s.service.platform === "mixlr");
    expect(mixlr?.figures).toBeNull();
    expect(await attendance.saveTyped(1, mixlr!.service.id, { watchHours: 654.2 })).toBe("not-youtube");
    const withPreacher = await attendance.saveTyped(1, mixlr!.service.id, { preacher: "Pastor B", downtime: "10 minutes" });
    expect(withPreacher).toMatchObject({ service: { preacher: "Pastor B", downtime: "10 minutes" } });
    expect(await attendance.saveTyped(1, 9999, { preacher: "x" })).toBe("gone");
  });

  it("deletes the figures row with the service", async () => {
    const [{ serviceId }] = await attendance.recordYouTube(1, [video()], at("16:25"));
    expect(await attendance.deleteService(1, serviceId)).toBe(true);
    const client = (globalThis as unknown as { __ldClient: { execute: (sql: string) => Promise<{ rows: Record<string, unknown>[] }> } }).__ldClient;
    const res = await client.execute("SELECT count(*) AS n FROM youtube_figures");
    expect(Number(res.rows[0].n)).toBe(0);
  });

  it("includes youtube_figures in the backup tables", () => {
    expect(transfer.DATA_TABLES).toContain("youtube_figures");
  });
});
