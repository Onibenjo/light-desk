"use client";

import { useCallback, useEffect, useState } from "react";
import type { Word } from "@/lib/wordTypes";
import { buildWordIndex, searchWords, wordById, type WordIndex, type WordMatch } from "@/lib/wordSearch";

export type WordsState = "loading" | "ready" | "failed";

/** Fetches the words and builds the index. Throws on a refusal, a network error or a body that isn't the words. */
export async function fetchWordIndex(fetcher: typeof fetch = fetch): Promise<WordIndex> {
  const res = await fetcher("/api/words");
  if (!res.ok) throw new Error(`words: ${res.status}`);
  const body: unknown = await res.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("words" in body) ||
    !("aliases" in body) ||
    !("english" in body) ||
    !Array.isArray(body.words) ||
    typeof body.aliases !== "object" ||
    body.aliases === null ||
    !Array.isArray(body.english)
  ) {
    throw new Error("words: unreadable");
  }
  return buildWordIndex(body.words as Word[], body.aliases as Record<string, string>, body.english as string[]);
}

/** Starts after the first paint has had its moment, so it never competes with the first verse. */
function whenIdle(run: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(run);
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, 1000);
  return () => clearTimeout(id);
}

/** Tells one load from another: only the latest started, and not since cancelled, may apply its outcome. */
export function createLoadGuard() {
  let current = 0;
  return {
    start: () => ++current,
    isCurrent: (token: number) => token === current,
    cancel: () => void ++current,
  };
}

/** The words, loaded once in the browser and searched there. */
export function useWords() {
  const [index, setIndex] = useState<WordIndex | null>(null);
  const [state, setState] = useState<WordsState>("loading");
  const [guard] = useState(createLoadGuard);

  const load = useCallback(() => {
    const token = guard.start();
    setState("loading");
    fetchWordIndex().then(
      (built) => {
        if (!guard.isCurrent(token)) return;
        setIndex(built);
        setState("ready");
      },
      () => {
        if (guard.isCurrent(token)) setState("failed");
      },
    );
  }, [guard]);

  useEffect(() => {
    const cancelIdle = whenIdle(load);
    return () => {
      cancelIdle();
      guard.cancel();
    };
  }, [load, guard]);

  const search = useCallback(
    (input: string): { matches: WordMatch[]; exact: Word | null } | null => (index ? searchWords(index, input) : null),
    [index],
  );
  const byId = useCallback((id: string): Word | null => (index ? wordById(index, id) : null), [index]);
  const retry = useCallback(() => {
    if (state === "failed") load();
  }, [state, load]);

  return { state, search, byId, retry };
}
