import { describe, it, expect } from "vitest";
import { createLoadGuard, fetchWordIndex, WordsLoadError } from "../src/app/useWords";
import { searchWords } from "../src/lib/wordSearch";

const body = { words: [{ id: "G26", lang: "Greek", script: "ἀγάπη", translit: "agapē", strongs: "agápē", meaning: "love", kjv: "", count: 1 }], aliases: {}, english: [] as string[] };
const ok = (async () => new Response(JSON.stringify(body))) as typeof fetch;

describe("fetchWordIndex", () => {
  it("builds a searchable index from the route's body", async () => {
    expect(searchWords(await fetchWordIndex(ok), "agape").exact?.id).toBe("G26");
  });
  it("passes the English words through, so they list rather than copy", async () => {
    const english = (async () => new Response(JSON.stringify({ ...body, english: ["agape"] }))) as typeof fetch;
    const r = searchWords(await fetchWordIndex(english), "agape");
    expect(r.exact).toBeNull();
    expect(r.matches[0].word.id).toBe("G26");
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
    const noEnglish = { words: body.words, aliases: body.aliases };
    await expect(fetchWordIndex((async () => new Response(JSON.stringify(noEnglish))) as typeof fetch)).rejects.toThrow();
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
