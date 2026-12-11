import { describe, it, expect } from "vitest";
import { createLoadGuard, fetchWordIndex, WordsLoadError } from "../src/app/useWords";
import { searchWords } from "../src/lib/wordSearch";

const body = { words: [{ id: "G26", lang: "Greek", script: "ἀγάπη", translit: "agapē", strongs: "agápē", meaning: "love", kjv: "", count: 1 }], aliases: {} };
const ok = (async () => new Response(JSON.stringify(body))) as typeof fetch;

describe("fetchWordIndex", () => {
  it("builds a searchable index from the route's body", async () => {
    expect(searchWords(await fetchWordIndex(ok), "agape").matches[0].word.id).toBe("G26");
    const aliased = (async () => new Response(JSON.stringify({ ...body, aliases: { agape: "G26" } }))) as typeof fetch;
    expect(searchWords(await fetchWordIndex(aliased), "agape").exact?.id).toBe("G26");
  });
  it("says which status refused it, and none when nothing was reached", async () => {
    const refused = await fetchWordIndex((async () => new Response("", { status: 401 })) as typeof fetch).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(WordsLoadError);
    expect((refused as WordsLoadError).status).toBe(401);
    const offline = await fetchWordIndex((async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch).catch((e: unknown) => e);
    expect(offline).toBeInstanceOf(WordsLoadError);
    expect((offline as WordsLoadError).status).toBeNull();
  });
  it("throws on a refusal, a network error or a body it can't read", async () => {
    await expect(fetchWordIndex((async () => new Response("", { status: 401 })) as typeof fetch)).rejects.toThrow();
    await expect(fetchWordIndex((async () => { throw new Error("offline"); }) as typeof fetch)).rejects.toThrow();
    await expect(fetchWordIndex((async () => new Response("{}")) as typeof fetch)).rejects.toThrow();
  });
});

describe("fetchWordIndex with English", () => {
  const reply = (extra: object) => (async () => new Response(JSON.stringify({ ...body, ...extra }))) as typeof fetch;
  it("searches by English when the body has it", async () => {
    expect(searchWords(await fetchWordIndex(reply({ english: { love: [["G26", 1]] } })), "love").matches[0].rank).toBe("english");
  });
  it("still loads, by spelling only, when the English is broken", async () => {
    const r = searchWords(await fetchWordIndex(reply({ english: "broken" })), "agape");
    expect(r.matches[0].word.id).toBe("G26");
    expect(r.matches[0].rank).not.toBe("english");
    const bad = searchWords(await fetchWordIndex(reply({ english: { love: [["G26"]], agape: "x" } })), "love");
    expect(bad.matches.every((m) => m.rank !== "english")).toBe(true);
  });
});

describe("createLoadGuard", () => {
  it("lets only the latest load apply, and none after a cancel", () => {
    const guard = createLoadGuard();
    const first = guard.start();
    expect(guard.isCurrent(first)).toBe(true);
    const second = guard.start();
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(second)).toBe(true);
    guard.cancel();
    expect(guard.isCurrent(second)).toBe(false);
  });
});
