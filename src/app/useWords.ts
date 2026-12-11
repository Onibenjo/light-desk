"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Word } from "@/lib/wordTypes";
import { parseEnglish } from "@/lib/englishWords";
import { buildWordIndex, searchWords, wordById, type WordIndex, type WordMatch } from "@/lib/wordSearch";

export type WordsState = "loading" | "ready" | "failed";

/** Why the words did not load: the HTTP status, or null when nothing reached the server. */
export class WordsLoadError extends Error {
  constructor(readonly status: number | null) {
    super(status === null ? "words: unreachable" : `words: ${status}`);
    this.name = "WordsLoadError";
  }
}

/** Fetches the words and builds the index. Throws a WordsLoadError on a refusal, a network error or a body that isn't the words. */
export async function fetchWordIndex(fetcher: typeof fetch = fetch): Promise<WordIndex> {
  let res: Response;
  try {
    res = await fetcher("/api/words");
  } catch {
    throw new WordsLoadError(null);
  }
  if (!res.ok) throw new WordsLoadError(res.status);
  const body: unknown = await res.json().catch(() => null);
  if (
    typeof body !== "object" ||
    body === null ||
    !("words" in body) ||
    !("aliases" in body) ||
    !Array.isArray(body.words) ||
    typeof body.aliases !== "object" ||
    body.aliases === null
  ) {
    throw new WordsLoadError(res.status);
  }
  return buildWordIndex(body.words as Word[], body.aliases as Record<string, string>, parseEnglish("english" in body ? body.english : null));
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
  const [failure, setFailure] = useState<WordsLoadError | null>(null);
  const [guard] = useState(createLoadGuard);
  // Whether a load has been started since mount; the first waits for an idle moment.
  const started = useRef(false);

  const load = useCallback(() => {
    started.current = true;
    const token = guard.start();
    setState("loading");
    fetchWordIndex().then(
      (built) => {
        if (!guard.isCurrent(token)) return;
        setIndex(built);
        setFailure(null);
        setState("ready");
      },
      (e: unknown) => {
        if (!guard.isCurrent(token)) return;
        setFailure(e instanceof WordsLoadError ? e : new WordsLoadError(null));
        setState("failed");
      },
    );
  }, [guard]);

  useEffect(() => {
    const cancelIdle = whenIdle(() => {
      if (!started.current) load();
    });
    return () => {
      cancelIdle();
      guard.cancel();
      started.current = false;
    };
  }, [load, guard]);

  const search = useCallback(
    (input: string): { matches: WordMatch[]; exact: Word | null } | null => (index ? searchWords(index, input) : null),
    [index],
  );
  const byId = useCallback((id: string): Word | null => (index ? wordById(index, id) : null), [index]);
  /** Loads again after a failure, or now if the idle load has not started yet. */
  const retry = useCallback(() => {
    if (state === "failed" || !started.current) load();
  }, [state, load]);

  return { state, failure, search, byId, retry };
}
