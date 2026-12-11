// GET /api/words is gated, and serves the bundled words with an ETag. The gate
// reads cookies, so each case fakes the request scope: none, or a session.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

const KEYS = ["CHURCH_PIN", "ADMIN_PIN"] as const;
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  process.env.CHURCH_PIN = "1111";
  process.env.ADMIN_PIN = "9999";
  vi.resetModules();
});

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.doUnmock("../src/lib/sessionGate");
});

describe("GET /api/words", () => {
  it("answers 401 locked without a session", async () => {
    const route = await import("../src/app/api/words/route");
    const res = await route.GET(new Request("http://localhost/api/words"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "locked" });
  });

  it("serves the words with an ETag, and a 304 to a repeat", async () => {
    vi.doMock("../src/lib/sessionGate", () => ({
      gate: async () => ({ branchId: 1, role: "admin", pinVersion: 1, branch: { id: 1 } }),
    }));
    const route = await import("../src/app/api/words/route");
    const res = await route.GET(new Request("http://localhost/api/words"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.words.length).toBeGreaterThan(13000);
    expect(body.aliases.zoe).toBe("G2222");
    expect(body.english.glory[0][0]).toBe("G1391");
    const etag = res.headers.get("etag");
    expect(etag).toBeTruthy();

    const again = await route.GET(new Request("http://localhost/api/words", { headers: { "If-None-Match": etag! } }));
    expect(again.status).toBe(304);
  });

  it("compresses for a client that accepts it", async () => {
    vi.doMock("../src/lib/sessionGate", () => ({
      gate: async () => ({ branchId: 1, role: "admin", pinVersion: 1, branch: { id: 1 } }),
    }));
    const route = await import("../src/app/api/words/route");
    const res = await route.GET(new Request("http://localhost/api/words", { headers: { "Accept-Encoding": "br, gzip" } }));
    expect(res.headers.get("content-encoding")).toBe("br");
  });
});
