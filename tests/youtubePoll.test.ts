// The five-minute round reading YouTube, against a real temporary file database.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { YouTubeResult, YouTubeVideo } from "../src/lib/youtube";

type GlobalWithClient = { __ldClient?: { close?: () => unknown } };

let dir: string;
let attendance: typeof import("../src/db/attendance");
let poll: typeof import("../src/lib/attendancePoll");
let yt: typeof import("../src/lib/youtube");

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "lightdesk-ytpoll-"));
  process.env.TURSO_DATABASE_URL = `file:${join(dir, "test.db")}`;
  delete process.env.TURSO_AUTH_TOKEN;
  process.env.YOUTUBE_API_KEY = "test-key";
  delete (globalThis as GlobalWithClient).__ldClient;
  vi.resetModules();
  const { ensureSchema } = await import("../src/db");
  attendance = await import("../src/db/attendance");
  poll = await import("../src/lib/attendancePoll");
  yt = await import("../src/lib/youtube");
  await ensureSchema();
  await attendance.setYouTubeChannel(1, {
    id: "UC1",
    title: "CLC Ilorin",
    uploads: "UU1",
  });
});

afterEach(() => {
  (globalThis as GlobalWithClient).__ldClient?.close?.();
  delete (globalThis as GlobalWithClient).__ldClient;
  delete process.env.YOUTUBE_API_KEY;
  rmSync(dir, { recursive: true, force: true });
});

const MIN = 60_000;
const HOUR = 60 * MIN;
const at = (hhmm: string, day = "2026-11-11") => Date.parse(`${day}T${hhmm}:00.000Z`);
const video = (change: Partial<YouTubeVideo> = {}): YouTubeVideo => ({
  id: "vid1",
  title: "Midweek Service",
  live: true,
  startedAt: at("16:24"),
  viewers: 120,
  views: 2900,
  likes: 40,
  ...change,
});
const mixlr = async () => ({ kind: "not-found" as const });

function fake(latest: () => YouTubeResult<YouTubeVideo[]>, byId: () => YouTubeResult<YouTubeVideo[]> = () => ({ kind: "ok", value: [] })) {
  return {
    latest: vi.fn(async () => latest()),
    byId: vi.fn(async () => byId()),
  };
}

describe("pollAttendance with YouTube", () => {
  it("records a live video as one service with one reading", async () => {
    const look = fake(() => ({ kind: "ok", value: [video()] }));
    const out = await poll.pollAttendance(at("16:25"), mixlr, undefined, look);
    expect(out.filter((o) => "platform" in o)).toEqual([
      {
        branchId: 1,
        platform: "youtube",
        kind: "recorded",
        videos: [
          {
            videoId: "vid1",
            serviceId: expect.any(Number),
            viewers: 120,
            started: true,
          },
        ],
      },
    ]);
    const list = await attendance.listServices(1);
    expect(list).toHaveLength(1);
    expect(list[0].service.platform).toBe("youtube");
    expect(look.byId).not.toHaveBeenCalled();
  });

  it("on quota pauses the project until Pacific midnight, then reads again", async () => {
    let answer: YouTubeResult<YouTubeVideo[]> = {
      kind: "ok",
      value: [video()],
    };
    const look = fake(() => answer);
    await poll.pollAttendance(at("16:25"), mixlr, undefined, look);
    answer = { kind: "quota" };
    const until = yt.nextPacificMidnight(at("16:30"));
    const out = await poll.pollAttendance(at("16:30"), mixlr, undefined, look);
    expect(out).toContainEqual({
      branchId: 1,
      platform: "youtube",
      kind: "quota",
      until,
    });
    const [svc] = await attendance.listServices(1);
    expect(svc.service.endedAt).toBeNull();

    look.latest.mockClear();
    const skipped = await poll.pollAttendance(at("16:35"), mixlr, undefined, look);
    expect(skipped).toContainEqual({
      branchId: 1,
      platform: "youtube",
      kind: "skipped",
      until,
    });
    expect(look.latest).not.toHaveBeenCalled();

    answer = { kind: "ok", value: [video()] };
    const after = await poll.pollAttendance(until + 5 * MIN, mixlr, undefined, look);
    expect(look.latest).toHaveBeenCalledTimes(1);
    expect(after.some((o) => "platform" in o && o.kind === "recorded")).toBe(true);
    expect((await attendance.getYouTubeState(1)).quotaUntil).toBeNull();
  });

  it("reads YouTube on the rounds at :00, :05, :10… only, though Mixlr is read every minute", async () => {
    const look = fake(() => ({ kind: "ok", value: [video()] }));
    for (const minute of ["16:25", "16:26", "16:27", "16:28", "16:29", "16:30"]) await poll.pollAttendance(at(minute) + 250, mixlr, undefined, look);
    expect(look.latest).toHaveBeenCalledTimes(2);
  });

  it("on unreachable leaves the service open and sets the error, cleared by the next ok round", async () => {
    let answer: YouTubeResult<YouTubeVideo[]> = {
      kind: "ok",
      value: [video()],
    };
    const look = fake(() => answer);
    await poll.pollAttendance(at("16:25"), mixlr, undefined, look);
    answer = { kind: "unreachable", reason: "timed out" };
    const out = await poll.pollAttendance(at("16:30"), mixlr, undefined, look);
    expect(out).toContainEqual({
      branchId: 1,
      platform: "youtube",
      kind: "unreachable",
      reason: "timed out",
    });
    expect((await attendance.listServices(1))[0].service.endedAt).toBeNull();
    expect((await attendance.getYouTubeState(1)).error).toBe("timed out");
    answer = { kind: "ok", value: [video()] };
    await poll.pollAttendance(at("16:35"), mixlr, undefined, look);
    expect((await attendance.getYouTubeState(1)).error).toBeNull();
  });

  it("refreshes figures of a service ended 2 h ago, and survives the video being gone", async () => {
    let live: YouTubeVideo[] = [video()];
    let fresh: YouTubeVideo[] = [];
    const look = fake(
      () => ({ kind: "ok", value: live }),
      () => ({ kind: "ok", value: fresh }),
    );
    await poll.pollAttendance(at("16:25"), mixlr, undefined, look);
    live = [video({ live: false, viewers: null })];
    fresh = [video({ live: false, viewers: null, views: 3500, likes: 55 })];
    await poll.pollAttendance(at("16:30"), mixlr, undefined, look);
    const [{ service }] = await attendance.listServices(1);
    expect(look.byId).toHaveBeenLastCalledWith(["vid1"]);
    expect((await attendance.findService(1, service.id))?.figures).toMatchObject({ views: 3500, likes: 55 });

    fresh = []; // made private
    await expect(poll.pollAttendance(at("18:30"), mixlr, undefined, look)).resolves.toBeDefined();
    expect((await attendance.findService(1, service.id))?.figures).toMatchObject({ views: 3500, likes: 55 });
  });

  it("does not ask for a service that ended more than a day ago", async () => {
    let live: YouTubeVideo[] = [video()];
    const look = fake(() => ({ kind: "ok", value: live }));
    await poll.pollAttendance(at("16:25"), mixlr, undefined, look);
    live = [];
    await poll.pollAttendance(at("16:30"), mixlr, undefined, look);
    look.byId.mockClear();
    await poll.pollAttendance(at("16:25") + 25 * HOUR, mixlr, undefined, look);
    expect(look.byId).not.toHaveBeenCalled();
  });

  it("does not poll YouTube without a key", async () => {
    delete process.env.YOUTUBE_API_KEY;
    const look = fake(() => ({ kind: "ok", value: [video()] }));
    const out = await poll.pollAttendance(at("16:25"), mixlr, undefined, look);
    expect(look.latest).not.toHaveBeenCalled();
    expect(out.some((o) => "platform" in o)).toBe(false);
  });

  it("a refresh that answers quota pauses YouTube for the whole project", async () => {
    let live: YouTubeVideo[] = [video()];
    const look = fake(
      () => ({ kind: "ok", value: live }),
      () => ({ kind: "quota" }),
    );
    await poll.pollAttendance(at("16:25"), mixlr, undefined, look);
    live = [];
    const until = yt.nextPacificMidnight(at("16:30"));
    const out = await poll.pollAttendance(at("16:30"), mixlr, undefined, look);
    expect(out).toContainEqual({ branchId: 1, platform: "youtube", kind: "quota", until });
    expect((await attendance.getYouTubeState(1)).quotaUntil).toBe(until);
  });

  it("after a quota answer the next branch is skipped with the same until and not asked", async () => {
    const { createBranch } = await import("../src/db/branches");
    const second = await createBranch({ name: "Second", churchPin: "222222", adminPin: null });
    expect(typeof second).toBe("object");
    await attendance.setYouTubeChannel(2, { id: "UC2", title: "Second", uploads: "UU2" });
    const look = fake(() => ({ kind: "quota" }));
    const until = yt.nextPacificMidnight(at("16:25"));
    const out = await poll.pollAttendance(at("16:25"), mixlr, undefined, look);
    expect(out.filter((o) => "platform" in o)).toEqual([
      { branchId: 1, platform: "youtube", kind: "quota", until },
      { branchId: 2, platform: "youtube", kind: "skipped", until },
    ]);
    expect(look.latest).toHaveBeenCalledTimes(1);
    expect((await attendance.getYouTubeState(2)).quotaUntil).toBe(until);
  });

  it("a database failure listing the YouTube branches does not throw out of the round", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(attendance, "branchesWithYouTube").mockRejectedValue(new Error("db down"));
    const look = fake(() => ({ kind: "ok", value: [] }));
    const out = await poll.pollAttendance(at("16:25"), mixlr, undefined, look);
    expect(out.filter((o) => "platform" in o)).toEqual([]);
    expect(spy).toHaveBeenCalledWith("[attendance] YouTube:", expect.any(Error));
    vi.restoreAllMocks();
  });
});
