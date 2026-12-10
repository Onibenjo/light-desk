// GET /api/words/verse is gated, and answers one verse's words. The gate reads
// cookies, so each case fakes the request scope: none, or a session.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { BOOKS } from "../src/lib/books";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

const KEYS = ["CHURCH_PIN", "ADMIN_PIN"] as const;
let saved: Record<string, string | undefined>;
const JOHN = BOOKS.findIndex((b) => b.name === "John");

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

const get = async (query: string) => {
  const route = await import("../src/app/api/words/verse/route");
  return route.GET(new Request(`http://localhost/api/words/verse${query}`));
};

describe("GET /api/words/verse", () => {
  it("answers 401 locked without a session", async () => {
    const res = await get(`?book=${JOHN}&chapter=3&verse=16`);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "locked" });
  });

  describe("with a session", () => {
    beforeEach(() => {
      vi.doMock("../src/lib/sessionGate", () => ({
        gate: async () => ({ branchId: 1, role: "viewer", pinVersion: 1, branch: { id: 1 } }),
      }));
    });

    it("gives the words of a verse, cacheable for a day", async () => {
      const res = await get(`?book=${JOHN}&chapter=3&verse=16`);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("private, max-age=86400");
      const { words } = await res.json();
      expect(words).toContainEqual(["loved", "G25"]);
    });

    it("answers an empty list for a verse past the end of the chapter", async () => {
      const res = await get(`?book=${JOHN}&chapter=3&verse=99`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ words: [] });
    });

    it("has the words of the last verse of Matthew 2, which kjv.json once left out", async () => {
      const res = await get(`?book=${BOOKS.findIndex((b) => b.name === "Matthew")}&chapter=2&verse=23`);
      expect(res.status).toBe(200);
      expect((await res.json()).words).toContainEqual(["A Nazarene", "G3480"]);
    });

    it.each([
      ["chapter 0", `?book=${JOHN}&chapter=0&verse=1`],
      ["verse 0", `?book=${JOHN}&chapter=3&verse=0`],
      ["a chapter that does not exist", `?book=${JOHN}&chapter=22&verse=1`],
      ["a book that does not exist", "?book=99&chapter=1&verse=1"],
      ["a fractional verse", `?book=${JOHN}&chapter=3&verse=1.5`],
      ["a verse that is not a number", `?book=${JOHN}&chapter=3&verse=x`],
      ["a book that is not a number", "?book=john&chapter=3&verse=16"],
      ["no book", "?chapter=3&verse=16"],
      ["no chapter", `?book=${JOHN}&verse=16`],
      ["no verse", `?book=${JOHN}&chapter=3`],
    ])("answers 400 for %s, in words the desk can show", async (_, query) => {
      const res = await get(query);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "That verse isn't in the Bible — check the reference" });
    });
  });
});
