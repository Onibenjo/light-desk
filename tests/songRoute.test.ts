// Who may change a song. Any unlocked device may correct lyrics (the operator
// who spots a typo mid-service is rarely the admin); deleting stays with the
// admin PIN. The real gate runs; only the session it reads is faked.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const session = { role: "church" as "church" | "admin" };
vi.mock("../src/lib/sessionGate", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/lib/sessionGate")>();
  const { NextResponse } = await import("next/server");
  return {
    ...real,
    // The real gate's logic, against a faked session: it reads cookies otherwise.
    gate: async (adminDenied?: string) => {
      if (adminDenied && session.role !== "admin") return NextResponse.json({ error: adminDenied }, { status: 403 });
      return { branchId: 1, role: session.role, pinVersion: 1, branch: { id: 1 } };
    },
  };
});

type GlobalWithClient = { __ldClient?: { close?: () => unknown } };

let dir: string;
let route: typeof import("../src/app/api/songs/[id]/route");
let songId: number;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "lightdesk-song-route-"));
  process.env.TURSO_DATABASE_URL = `file:${join(dir, "test.db")}`;
  delete process.env.TURSO_AUTH_TOKEN;
  delete (globalThis as GlobalWithClient).__ldClient;
  vi.resetModules();
  const { ensureSchema, db } = await import("../src/db");
  const { songs } = await import("../src/db/schema");
  await ensureSchema();
  const now = new Date();
  const [row] = await db
    .insert(songs)
    .values({ guid: "g1", title: "El Roi", author: null, sections: JSON.stringify(["a\nb"]), source: "manual", createdAt: now, updatedAt: now })
    .returning({ id: songs.id });
  songId = row.id;
  route = await import("../src/app/api/songs/[id]/route");
  session.role = "church";
});

afterEach(() => {
  (globalThis as GlobalWithClient).__ldClient?.close?.();
  delete (globalThis as GlobalWithClient).__ldClient;
  rmSync(dir, { recursive: true, force: true });
});

const params = () => ({ params: Promise.resolve({ id: String(songId) }) });

describe("editing a song", () => {
  it("is allowed with the church PIN", async () => {
    const req = new Request(`http://desk/api/songs/${songId}`, { method: "PATCH", body: JSON.stringify({ title: "El Roi", author: "", lyrics: "a\nb fixed" }) });
    const res = await route.PATCH(req, params());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { song: { sections: string[] } };
    expect(body.song.sections).toEqual(["a\nb fixed"]);
  });
});

describe("deleting a song", () => {
  it("still needs the admin PIN", async () => {
    const res = await route.DELETE(new Request(`http://desk/api/songs/${songId}`, { method: "DELETE" }), params());
    expect(res.status).toBe(403);
  });

  it("works with the admin PIN", async () => {
    session.role = "admin";
    const res = await route.DELETE(new Request(`http://desk/api/songs/${songId}`, { method: "DELETE" }), params());
    expect(res.status).toBe(200);
  });
});
