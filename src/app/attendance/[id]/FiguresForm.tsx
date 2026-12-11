"use client";

import { useState } from "react";
import type { YouTubeFigures } from "@/db/attendance";
import { parseCount, parseHours, type Typed } from "@/lib/typedFigures";

const text = (n: number | null) => (n === null ? "" : String(n));

export type Drafts = { hours: string; subs: string; views: string; likes: string; who: string; down: string };

/** The saved values as the text the fields show. Only what a person typed and saved: what YouTube reports never reaches the form's state. */
export function draftsOf(figures: Pick<YouTubeFigures, "watchHours" | "newSubscribers" | "viewsTyped" | "likesTyped"> | null, preacher: string | null, downtime: string | null): Drafts {
  return { hours: text(figures?.watchHours ?? null), subs: text(figures?.newSubscribers ?? null), views: text(figures?.viewsTyped ?? null), likes: text(figures?.likesTyped ?? null), who: preacher ?? "", down: downtime ?? "" };
}

/**
 * When the saved values change underneath the form (a save, another device),
 * a field takes the new value only if the person had not edited it; an
 * edited field keeps what they typed.
 */
export function syncDrafts(drafts: Drafts, was: Drafts, now: Drafts): Drafts {
  const next = { ...drafts };
  for (const k of Object.keys(now) as (keyof Drafts)[]) if (drafts[k] === was[k]) next[k] = now[k];
  return next;
}

interface Props {
  /** Null for a Mixlr service, which has only the preacher and the downtime. */
  figures: YouTubeFigures | null;
  preacher: string | null;
  downtime: string | null;
  busy: boolean;
  /** Sends the checked fields; true when they were saved. */
  onSave: (fields: Record<string, number | string | null>) => Promise<boolean>;
}

function Field({ id, label, value, onChange, error, hint, inputMode, maxLength }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; inputMode?: "numeric" | "decimal"; maxLength?: number }) {
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="block text-sm text-[var(--muted)]">
        {label}
      </label>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} inputMode={inputMode} maxLength={maxLength} aria-invalid={error ? true : undefined} aria-describedby={[hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined} className="field w-full" />
      {hint && (
        <p id={`${id}-hint`} className="text-[13px] text-[var(--muted)]">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-warn-fg">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * The figures a person types: watch time and new subscribers from YouTube
 * Studio, optional views and likes overrides, and for any service the preacher
 * and any downtime. Each entry is checked here with the route's rules, and a
 * bad one is told off without anything being sent.
 */
export default function FiguresForm({ figures, preacher, downtime, busy, onSave }: Props) {
  const incoming = draftsOf(figures, preacher, downtime);
  const [base, setBase] = useState(incoming);
  const [drafts, setDrafts] = useState(incoming);
  if (JSON.stringify(base) !== JSON.stringify(incoming)) {
    setBase(incoming);
    setDrafts(syncDrafts(drafts, base, incoming));
  }
  const { hours, subs, views, likes, who, down } = drafts;
  const set = (k: keyof Drafts) => (v: string) => setDrafts((d) => ({ ...d, [k]: v }));
  const [setHours, setSubs, setViews, setLikes, setWho, setDown] = (["hours", "subs", "views", "likes", "who", "down"] as const).map(set);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function submit() {
    const fields: Record<string, number | string | null> = {};
    const found: Record<string, string> = {};
    const take = (key: string, result: Typed) => {
      if (result.ok) fields[key] = result.value;
      else found[key] = result.error;
    };
    if (figures) {
      take("watchHours", parseHours(hours));
      take("newSubscribers", parseCount(subs));
      take("viewsTyped", parseCount(views));
      take("likesTyped", parseCount(likes));
    }
    for (const [key, value] of [["preacher", who], ["downtime", down]] as const) {
      if (value.trim().length > 120) found[key] = "Keep it under 120 characters";
      else fields[key] = value.trim() === "" ? null : value.trim();
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    await onSave(fields);
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {figures && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="watch-hours" label="Watch time (hours)" value={hours} onChange={setHours} error={errors.watchHours} hint="e.g. 654.2" inputMode="decimal" />
          <Field id="new-subscribers" label="New subscribers" value={subs} onChange={setSubs} error={errors.newSubscribers} inputMode="numeric" />
          <Field id="views-typed" label="Views (optional override)" value={views} onChange={setViews} error={errors.viewsTyped} hint={figures.views === null ? undefined : `YouTube says ${figures.views}`} inputMode="numeric" />
          <Field id="likes-typed" label="Likes (optional override)" value={likes} onChange={setLikes} error={errors.likesTyped} hint={figures.likes === null ? undefined : `YouTube says ${figures.likes}`} inputMode="numeric" />
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="preacher" label="Preacher" value={who} onChange={setWho} error={errors.preacher} maxLength={120} />
        <Field id="downtime" label="Downtime" value={down} onChange={setDown} error={errors.downtime} hint="e.g. 20 minutes of no sound" maxLength={120} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="btn">
          Save
        </button>
      </div>
    </form>
  );
}
