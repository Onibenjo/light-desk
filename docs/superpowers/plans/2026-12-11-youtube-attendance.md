# YouTube Attendance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record YouTube live services beside Mixlr (five-minute viewer readings, views, likes, typed watch time, subscribers, preacher, downtime) and build the combined report and the YouTube engagement report.

**Architecture:** A YouTube stream is a row in the existing `services` table with `platform = 'youtube'`; its viewer counts go into `listener_readings`, so half-hour picking, summary, setlist link and backups are shared with Mixlr. A new `youtube_figures` table holds views, likes and the typed figures. A Mixlr and a YouTube service on the same service order whose times overlap form a group; the combined report and Telegram work on groups.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Drizzle on Turso/libSQL, Vitest 4, YouTube Data API v3 over `fetch` (no SDK).

**Spec:** `docs/superpowers/specs/2026-12-11-youtube-attendance-design.md` (read with `docs/superpowers/specs/2026-11-11-attendance-design.md`, which it extends).

## Global Constraints

- Read the relevant guide in `node_modules/next/dist/docs/` before writing route or page code (AGENTS.md); if that path is denied, follow the existing routes under `src/app/api/attendance/` exactly and say so in the report.
- No new dependencies. YouTube is called with `fetch`, like `src/lib/mixlr.ts`.
- Server key: `YOUTUBE_API_KEY`. Test base override: `YOUTUBE_API_BASE`, default `https://www.googleapis.com/youtube/v3/`.
- Only free API-key calls: `channels.list`, `playlistItems.list`, `videos.list` (1 unit each). Never `search.list` (100 units).
- A Mixlr-only service's copied report, live update and Telegram message are byte-identical to today's, except a `Downtime: …` line when downtime is typed. Every existing test in `tests/attendance*.test.ts`, `tests/telegram*.test.ts`, `tests/mixlr.test.ts` passes unchanged.
- A round that cannot reach YouTube is skipped for YouTube, never recorded as off air.
- Quota message, verbatim: `YouTube's daily allowance is used up — counts resume after midnight Pacific time`
- Hidden count, verbatim: `viewer count hidden on YouTube`
- Preacher and downtime: trimmed, at most 120 characters; empty means none.
- Watch time: a number ≥ 0 with at most one decimal place. New subscribers, views and likes overrides: whole numbers ≥ 0.
- Report heading: trimmed, at most 60 characters; empty means the branch's name.
- Greeting by hour in the time zone used: `< 12` `Good morning, Sirs and Mas`; `< 16` `Good afternoon, Sirs and Mas`; else `Good evening, Sirs and Mas`.
- No Claude/Anthropic attribution in commits. Do not start a dev server; do not read or copy any `.env` file.

## Review Focus

1. A Mixlr round ending a live YouTube service (today `closeOpen` ends every open service of the branch) → each platform closes only its own services. Test in Task 2.
2. Quota exhausted mid-service → no readings and no service ended until after midnight Pacific; the half hours missed are gaps, not zeros. Test in Task 3.
3. YouTube streaming longer than Mixlr (or the reverse) → the combined report posts once, after the later one ends, never twice. Test in Task 5.
4. A video made private or deleted after it ends → its last views and likes stay; nothing throws. Test in Task 3.
5. Watch time typed as `654,2`, `-1`, `12.34` or a word → refused with a sentence, nothing saved. Test in Task 6.

---

### Task 1: The YouTube client

**Files:**
- Create: `src/lib/youtube.ts`
- Create: `scripts/youtube-probe.mts`; add `"youtube:probe": "node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/youtube-probe.mts"` to `package.json`; the script imports `src/lib/youtube.ts` by relative path, as `scripts/build-words.mts` imports `src/lib/wordBuild.ts`
- Test: `tests/youtube.test.ts`

**Interfaces:**
- Produces:
  - `youtubeKey(): string | null` (trimmed `YOUTUBE_API_KEY`, null when blank)
  - `type ChannelRef = { handle: string } | { id: string }`
  - `cleanYouTubeChannel(raw: string): ChannelRef | null` — accepts `@handle`, `youtube.com/@handle` (any scheme/`www.`/`m.`, trailing path ignored), `youtube.com/channel/UC…`, bare `UC` + 22 chars
  - `interface YouTubeChannel { id: string; title: string; uploads: string }`
  - `interface YouTubeVideo { id: string; title: string; live: boolean; startedAt: number | null; viewers: number | null; views: number | null; likes: number | null }`
  - `type YouTubeResult<T> = { kind: "ok"; value: T } | { kind: "not-found" } | { kind: "quota" } | { kind: "unreachable"; reason: string }`
  - `parseChannel(json: unknown): YouTubeChannel | null`, `parseUploads(json: unknown): string[]`, `parseVideos(json: unknown): YouTubeVideo[]`
  - `fetchYouTubeChannel(ref: ChannelRef): Promise<YouTubeResult<YouTubeChannel>>`
  - `fetchLatestVideos(uploads: string): Promise<YouTubeResult<YouTubeVideo[]>>` — `playlistItems.list` (`part=contentDetails`, `maxResults=5`) then `videos.list` (`part=snippet,liveStreamingDetails,statistics`) for those ids
  - `fetchVideos(ids: string[]): Promise<YouTubeResult<YouTubeVideo[]>>` — at most 50 ids; an id missing from the answer is simply absent
  - `nextPacificMidnight(now: number): number` — next 00:00 in `America/Los_Angeles`

Parsing rules: `live` is `snippet.liveBroadcastContent === "live"`; `viewers` is `Number(liveStreamingDetails.concurrentViewers)` when it is a string of digits, else null; `views`/`likes` likewise from `statistics.viewCount`/`likeCount`; `startedAt` from `liveStreamingDetails.actualStartTime`. Any item missing `id` or `snippet` is dropped. Quota: HTTP 403 whose `error.errors[].reason` is `quotaExceeded` or `dailyLimitExceeded` → `{ kind: "quota" }`. `channels.list` with no `items` → `not-found`. No key → `{ kind: "unreachable", reason: "YOUTUBE_API_KEY is not set" }`. Network error, timeout (10 s), other non-2xx, non-JSON → `unreachable`. Never throws.

- [ ] **Step 1: Write the failing tests** in `tests/youtube.test.ts`, stubbing `fetch` with `vi.stubGlobal`:
  - `cleanYouTubeChannel`: `"@CitizensofLightChurch"` and `"https://www.youtube.com/@CitizensofLightChurch/streams"` → `{ handle: "CitizensofLightChurch" }`; `"youtube.com/channel/UCabcdefghijklmnopqrstuv"` → `{ id: "UCabcdefghijklmnopqrstuv" }`; `""`, `"hello world"`, `"https://example.com/@x"` → null.
  - `parseVideos` on a fixture with one live video (`concurrentViewers: "787"`, `viewCount: "2900"`, `likeCount: "236"`) → `{ live: true, viewers: 787, views: 2900, likes: 236 }`; a live video without `concurrentViewers` → `viewers: null`; a `"none"` video → `live: false`; `likeCount` absent (likes hidden) → `likes: null`; garbage (`null`, `{items: "x"}`) → `[]`.
  - `fetchLatestVideos` makes exactly two requests, both carrying `key=`, and returns the parsed videos.
  - 403 `quotaExceeded` → `{ kind: "quota" }`; 500 → `unreachable`; `fetch` rejecting → `unreachable`; no key → `unreachable` without calling `fetch`.
  - `nextPacificMidnight(Date.UTC(2026, 11, 13, 20, 0))` → `Date.UTC(2026, 11, 14, 8, 0)` (PST); `nextPacificMidnight(Date.UTC(2026, 6, 1, 6, 59))` → `Date.UTC(2026, 6, 1, 7, 0)` (PDT).
- [ ] **Step 2: Run** `npx vitest run tests/youtube.test.ts --reporter=dot` — expect FAIL (module missing).
- [ ] **Step 3: Implement `src/lib/youtube.ts`** to the interfaces above, mirroring `fetchChannelView` in `src/lib/mixlr.ts` (same `user-agent`, `cache: "no-store"`, timeout).
- [ ] **Step 4: Implement the probe** `scripts/youtube-probe.mts <channel>`: cleans the argument, fetches the channel, prints its title and uploads id, then the five newest videos as `id  live|upcoming|none  viewers  title`. Exits 1 with the reason on any non-ok result.
- [ ] **Step 5: Run** the test file — expect PASS. Run `npx tsc --noEmit`.
- [ ] **Step 6: Commit** `git add src/lib/youtube.ts scripts/youtube-probe.mts package.json tests/youtube.test.ts && git commit -m "Read YouTube channels and live videos with an API key"`

> Manual gate for the operator (not the implementer): with `YOUTUBE_API_KEY` set, run `npm run youtube:probe -- @CitizensofLightChurch` while the channel is live. The live video must be listed as `live`. If it is not, stop before Task 3 and replan detection on the channel's `/live` page.

### Task 2: Storage — platform, YouTube figures, typed fields

**Files:**
- Modify: `src/db/schemaSql.ts` (new table, `ADDED_COLUMNS`), `src/db/schema.ts`, `src/db/attendance.ts`, `src/lib/dbTransfer.ts` (`DATA_TABLES` gains `"youtube_figures"` after `"listener_readings"`)
- Test: `tests/attendanceDb.test.ts` (add cases), `tests/youtubeDb.test.ts`

**Interfaces:**
- Consumes: `YouTubeVideo`, `YouTubeChannel` (Task 1).
- Produces (all in `src/db/attendance.ts`):
  - Columns: `services.platform TEXT NOT NULL DEFAULT 'mixlr'`, `services.preacher TEXT`, `services.downtime TEXT`; `branches.youtube_channel TEXT`, `branches.youtube_title TEXT`, `branches.youtube_uploads TEXT`, `branches.youtube_error TEXT`, `branches.youtube_quota_until INTEGER`, `branches.report_heading TEXT`.
  - Table `youtube_figures (service_id INTEGER PRIMARY KEY REFERENCES services(id), views INTEGER, likes INTEGER, fetched_at INTEGER, views_typed INTEGER, likes_typed INTEGER, watch_hours REAL, new_subscribers INTEGER)`.
  - `type Platform = "mixlr" | "youtube"`
  - `interface YouTubeFigures { views: number | null; likes: number | null; fetchedAt: number | null; viewsTyped: number | null; likesTyped: number | null; watchHours: number | null; newSubscribers: number | null }`
  - `ServiceRecord` gains `platform: Platform; preacher: string | null; downtime: string | null`; `ServiceWithReadings` gains `figures: YouTubeFigures | null` (null for Mixlr).
  - `endOpenServices(branchId: number, platform: Platform = "mixlr")`; `closeOpen` takes a platform; `recordSnapshot` closes only `mixlr` services and looks up only `mixlr` rows.
  - `getYouTubeChannel(branchId): Promise<{ id: string; title: string; uploads: string } | null>`; `setYouTubeChannel(branchId, channel: YouTubeChannel | null)` — clearing or changing ends open YouTube services
  - `branchesWithYouTube(): Promise<{ branchId: number; uploads: string; quotaUntil: number | null }[]>`
  - `setYouTubeState(branchId: number | "all", state: { error?: string | null; quotaUntil?: number | null })`; `getYouTubeState(branchId): Promise<{ error: string | null; quotaUntil: number | null }>`
  - `getReportHeading(branchId): Promise<string | null>`; `setReportHeading(branchId, heading: string | null)`
  - `type RecordedVideo = { videoId: string; serviceId: number; viewers: number | null; started: boolean }`
  - `recordYouTube(branchId: number, videos: YouTubeVideo[], now: number): Promise<RecordedVideo[]>` — each `live` video: key `youtube:<id>`, rejoin within `REJOIN_MS`, new rows linked to the active setlist, title follows the video, `endedAt` cleared, reading stored when `viewers !== null`, figures upserted (`views`, `likes`, `fetched_at`); then open YouTube services whose video is not live are ended at their last reading. Same race safety as `recordSnapshot`.
  - `youtubeToRefresh(branchId: number, now: number): Promise<{ serviceId: number; videoId: string }[]>` — YouTube services ended within the last 24 h
  - `refreshFigures(serviceId: number, video: YouTubeVideo, now: number): Promise<void>` — updates `views`/`likes`/`fetched_at` only where the new value is not null
  - `type TypedFields = Partial<{ watchHours: number | null; newSubscribers: number | null; viewsTyped: number | null; likesTyped: number | null; preacher: string | null; downtime: string | null }>`
  - `saveTyped(branchId: number, id: number, fields: TypedFields): Promise<ServiceWithReadings | "gone" | "not-youtube">` — the four figure fields only on a YouTube service (`"not-youtube"` otherwise); preacher/downtime on any
  - `deleteService` also deletes the `youtube_figures` row.

- [ ] **Step 1: Write failing tests:**
  - `tests/attendanceDb.test.ts`: "a Mixlr round off air leaves a live YouTube service open" — create a YouTube service via `recordYouTube`, then `recordSnapshot(branch, OFF_AIR, now)`; the YouTube service's `endedAt` is still null. And the reverse: `recordYouTube(branch, [], now)` leaves a live Mixlr service open.
  - `tests/youtubeDb.test.ts`: first live video opens a service with `platform: "youtube"`, `started: true`, one reading, figures `views: 2900`; a second round 5 min later adds a reading, `started: false`; a round with the video `live: false` ends it at its last reading; the video live again within 3 h reopens the same row; `viewers: null` stores no reading but still opens the service; two live videos → two services; `setYouTubeChannel(branch, null)` ends the open YouTube service; `saveTyped` with `watchHours: 654.2` on a Mixlr service → `"not-youtube"`, with `preacher` on a Mixlr service → saved; `refreshFigures` with `views: null` keeps the old views; `deleteService` removes the figures row; `DATA_TABLES` contains `youtube_figures`.
- [ ] **Step 2: Run** `npx vitest run tests/attendanceDb.test.ts tests/youtubeDb.test.ts --reporter=dot` — expect FAIL.
- [ ] **Step 3: Implement** schema, columns and the functions above. Existing rows read as `platform: "mixlr"` through the column default; the `services_once` index is unchanged (YouTube keys are prefixed).
- [ ] **Step 4: Run** the two files plus `tests/attendance.test.ts tests/attendanceRoute.test.ts tests/telegram.test.ts` — expect PASS.
- [ ] **Step 5: Commit** `git commit -m "Store YouTube services, figures and typed fields beside Mixlr"`

### Task 3: The round reads YouTube

**Files:**
- Modify: `src/lib/attendancePoll.ts`
- Test: `tests/youtubePoll.test.ts`

**Interfaces:**
- Consumes: Task 1 fetchers, Task 2 `branchesWithYouTube`, `recordYouTube`, `youtubeToRefresh`, `refreshFigures`, `setYouTubeState`, `endOpenServices`.
- Produces:
  - `interface YouTubeLook { latest: (uploads: string) => Promise<YouTubeResult<YouTubeVideo[]>>; byId: (ids: string[]) => Promise<YouTubeResult<YouTubeVideo[]>> }`
  - `type YouTubeOutcome = { branchId: number; platform: "youtube" } & ({ kind: "recorded"; videos: RecordedVideo[] } | { kind: "quota"; until: number } | { kind: "unreachable"; reason: string } | { kind: "failed"; reason: string } | { kind: "skipped"; until: number })`
  - `pollAttendance(now, look, bot?, youtube: YouTubeLook = { latest: fetchLatestVideos, byId: fetchVideos })` returns `(PollOutcome | YouTubeOutcome)[]`; Mixlr outcomes unchanged in shape.

Behaviour per YouTube branch, after the Mixlr branches and before `sendToTelegram`: skip with `skipped` while `quotaUntil > now`; else `latest(uploads)`. `ok` → `recordYouTube`, then `byId` for `youtubeToRefresh` ids (one call, skipped when empty) → `refreshFigures` for each returned video; `setYouTubeState(branchId, { error: null, quotaUntil: null })`. `quota` (from either call) → `setYouTubeState("all", { quotaUntil: nextPacificMidnight(now) })`, nothing ended. `unreachable` → `setYouTubeState(branchId, { error: reason })`, nothing ended. A thrown error → `failed`. No `YOUTUBE_API_KEY` → YouTube branches are not polled at all.

- [ ] **Step 1: Write failing tests** with a fake `YouTubeLook`:
  - live video → one YouTube service, one reading; Mixlr branch outcomes unchanged.
  - `quota` → outcome `quota` with `until = nextPacificMidnight(now)`, the open YouTube service stays open, the next round before `until` is `skipped` and calls nothing, the round after `until` reads again.
  - `unreachable` → open service stays open, `youtube_error` set; next `ok` round clears it.
  - ended 2 h ago and the video absent from `byId` (made private) → figures unchanged, no throw; ended 25 h ago → `byId` not called for it.
  - no key → `latest` never called.
- [ ] **Step 2: Run** `npx vitest run tests/youtubePoll.test.ts --reporter=dot` — expect FAIL.
- [ ] **Step 3: Implement** in `src/lib/attendancePoll.ts`.
- [ ] **Step 4: Run** it and `tests/attendance*.test.ts tests/telegram.test.ts` — expect PASS.
- [ ] **Step 5: Commit** `git commit -m "Read each branch's YouTube channel every round"`

### Task 4: Groups and the two reports

**Files:**
- Create: `src/lib/attendanceReports.ts`
- Modify: `src/lib/attendance.ts` (extract the stats block; `attendanceReport` keeps its signature and output)
- Test: `tests/attendanceReports.test.ts`

**Interfaces:**
- Produces:
  - `groupMembers(service: ServiceWithReadings, candidates: ServiceWithReadings[], now: number): ServiceWithReadings[]` — the service plus, for each other platform, the earliest-started candidate with the same non-null `setlistId` whose `[startedAt, endedAt ?? now]` overlaps the service's. Sorted by `startedAt`, then `id`. No setlist → just the service.
  - `groupLead(members: ServiceWithReadings[]): ServiceWithReadings` — the first.
  - `interface PlatformFigures { marks: Mark[]; summary: Summary }`
  - `combinedReport(input: { title: string; branch: string; startedAt: number; timeZone?: string; mixlr: PlatformFigures | null; youtube: (PlatformFigures & { views: number | null; likes: number | null }) | null; downtime: string | null }): string`
  - `liveUpdate(input: { title: string; branch: string; startedAt: number; timeZone?: string; mixlr: Mark | null | undefined; youtube: Mark | null | undefined }): string` — `undefined` means the platform is not in the group; `null` means in it with no half hour yet
  - `engagementReport(input: { heading: string; title: string; startedAt: number; preacher: string | null; views: number; likes: number; watchHours: number; newSubscribers: number; now: number; timeZone?: string }): string`
  - `longDay(ms: number, timeZone?: string): string` → `"Thursday, 10th December 2026"`; `greeting(now: number, timeZone?: string): string`
  - `shownViews(f: YouTubeFigures): number | null` (typed ?? fetched), `shownLikes(f)` likewise
  - `engagementReady(f: YouTubeFigures | null): boolean` — `watchHours` and `newSubscribers` not null, and `shownViews`/`shownLikes` not null

Layout rules: the Mixlr block is today's (`MIXLR ALL STATS` … `HIGHEST STATS`); the YouTube block is the same with `YOUTUBE ALL STATS`; a platform with no readings is left out; no readings anywhere → today's `No readings were taken.`; `YOUTUBE ENGAGEMENT` with `Views - n` and `Likes - n` lines, each only when known, the section only when one is known; `Downtime: <text>` last, only when set; blank line between sections. `liveUpdate` with only Mixlr equals today's live text exactly; with both: `Mixlr Stats`, its line (or `No readings yet.`), `YouTube Stats`, its line. Engagement: watch time as `watchHours.toFixed(1)` + ` hours`; Preacher line and its blank line omitted when null.

- [ ] **Step 1: Write failing tests** pinning, in `Africa/Lagos`:
  - `combinedReport` with Mixlr `76, 117, 125, 112`, YouTube `524, 656, 787, 785`, views 2900, likes 236, downtime `"1 h (4 issues)"` → exactly the spec's combined sample (title `Freedom Conference Day 2 | Evening Session`, branch `CLC Global`, Thursday 10 Dec 2026, half hours ending 7:00/7:30/8:00/8:30 PM, highest `7:30 PM - 8:00 PM`).
  - Mixlr only, no downtime → `=== attendanceReport(...)` for the same input; with downtime → that plus `\n\nDowntime: 1 h (4 issues)`.
  - YouTube only → no `MIXLR` lines.
  - `engagementReport` for 10 Dec 2026, now 22:48 Lagos → exactly the spec's engagement sample; preacher null → no `Preacher:` line and no double blank line; `watchHours: 654` → `Watch Time - 654.0 hours`.
  - `longDay` ordinals: 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 22nd, 23rd, 31st.
  - `greeting` at 11:59 → morning, 12:00 → afternoon, 15:59 → afternoon, 16:00 → evening (Lagos).
  - `groupMembers`: same setlist + overlap → both; same setlist, YouTube starts after Mixlr ended → alone; different setlists → alone; Mixlr with two overlapping YouTube services → the earlier one only.
  - `liveUpdate` Mixlr only → equals `attendanceReport({..., live: true})`.
- [ ] **Step 2: Run** `npx vitest run tests/attendanceReports.test.ts --reporter=dot` — expect FAIL.
- [ ] **Step 3: Implement.** Keep `attendanceReport` as a thin wrapper so `tests/attendance.test.ts` passes unchanged.
- [ ] **Step 4: Run** it and `tests/attendance.test.ts` — expect PASS.
- [ ] **Step 5: Commit** `git commit -m "Build the combined and YouTube engagement reports"`

### Task 5: Telegram posts groups

**Files:**
- Modify: `src/lib/attendanceTelegram.ts`, `src/lib/telegram.ts` (`reportMessage` gains `label = "Mixlr attendance"` as a 4th parameter), `src/db/attendance.ts` (add `groupOf`)
- Test: `tests/telegram.test.ts` (add cases)

**Interfaces:**
- Consumes: Task 4 `groupMembers`, `groupLead`, `combinedReport`, `liveUpdate`, `engagementReport`, `engagementReady`, `greeting`; Task 2 records.
- Produces:
  - `groupOf(branchId: number, id: number, now: number): Promise<ServiceWithReadings[]>` in `src/db/attendance.ts` (empty when gone)
  - `messageFor(group: ServiceWithReadings[], branchName: string, now: number, liveNote?: string): string` — label `Mixlr attendance`, `YouTube attendance` or `Mixlr and YouTube attendance` by the platforms present
  - `sendReportNow(...)` unchanged signature; posts the group's message and marks the lead
  - `sendEngagementNow(branchId: number, branchName: string, heading: string | null, chatId: string, serviceId: number, now?: number, bot?: Bot, byId?: (ids: string[]) => Promise<YouTubeResult<YouTubeVideo[]>>): Promise<"gone" | "not-youtube" | "incomplete" | BotResult<number>>` — refreshes the figures first (a failed refresh keeps the stored ones), label `YouTube engagement`, not tracked for edits

`deliverReports` changes: updates — live services are mapped to their group lead, each lead once; the mark is the latest `updateMark` among the group's live members; claimed on the lead. Reports due — a service that is not its group's lead is skipped; a group with any member on air is skipped; a group with no readings is skipped; claimed and marked on the lead. Edits — recomputed from the lead's group.

- [ ] **Step 1: Write failing tests:**
  - Mixlr-only: every existing test unchanged and green.
  - Mixlr ends 21:00, YouTube (same setlist, overlapping) ends 21:10: round at 21:05 posts nothing; round at 21:10 posts one message with both blocks; round at 21:15 posts nothing new.
  - live update at a half hour with both on air → one message containing `Mixlr Stats` and `YouTube Stats`; the next round at the same mark posts nothing.
  - YouTube-only group → label `YouTube attendance`.
  - `sendEngagementNow` without watch time → `"incomplete"` and nothing sent; on a Mixlr service → `"not-youtube"`; complete → one message whose `<pre>` holds the engagement report, views from the refreshed figures.
- [ ] **Step 2: Run** `npx vitest run tests/telegram.test.ts --reporter=dot` — expect FAIL on the new cases.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `tests/telegram.test.ts tests/telegramRoute.test.ts tests/attendance*.test.ts` — expect PASS.
- [ ] **Step 5: Commit** `git commit -m "Post one report per Mixlr and YouTube group to Telegram"`

### Task 6: Routes

**Files:**
- Create: `src/app/api/attendance/youtube-channel/route.ts` (PUT, admin), `src/app/api/attendance/report-heading/route.ts` (PUT, admin), `src/app/api/attendance/[id]/engagement/route.ts` (GET church PIN; POST church PIN = send to Telegram)
- Modify: `src/app/api/attendance/route.ts`, `src/app/api/attendance/[id]/route.ts` (GET detail, PATCH typed fields), `src/lib/attendanceView.ts`
- Test: `tests/youtubeRoute.test.ts`, `tests/attendanceRoute.test.ts` (add cases)

**Interfaces:**
- `ServiceSummary` gains `platform: Platform`. `AttendanceList` gains `youtube: { configured: boolean; channel: { id: string; title: string } | null; error: string | null; quotaUntil: number | null }` and `reportHeading: string | null`.
- `ServiceDetail` gains `figures: YouTubeFigures | null`, `partners: { service: ServiceRecord; readings: Reading[]; marks: Mark[]; summary: Summary; figures: YouTubeFigures | null }[]` (the rest of the group), `reportHeading: string | null`.
- `PUT /api/attendance/youtube-channel { channel }`: no key → 400 `Set YOUTUBE_API_KEY on the server to record YouTube`; unparseable → 400 `Enter the channel's link or @handle, like @CitizensofLightChurch`; `not-found` → 400 `YouTube has no channel at that address`; `quota`/`unreachable` → 502 `Couldn't reach YouTube — try again in a minute`; ok → saved, `{ ok: true, channel: { id, title } }`; `""` → cleared.
- `PUT /api/attendance/report-heading { heading }` → trimmed, > 60 chars → 400 `Keep the heading under 60 characters`; `""` → null.
- `PATCH /api/attendance/:id` accepts `setlistId` as today, or any of `watchHours`, `newSubscribers`, `viewsTyped`, `likesTyped`, `preacher`, `downtime` (each may be null to clear). Errors: watch time → 400 `Watch time is hours, like 654.2`; the three counts → 400 `Enter a whole number`; text over 120 → 400 `Keep it under 120 characters`; figures on a Mixlr service → 400 `Only a YouTube service has these figures`.
- `GET /api/attendance/:id/engagement` → refreshes figures (one `videos.list`), returns `{ figures }`; refresh failure returns the stored figures with `stale: true`.
- `POST /api/attendance/:id/engagement` → `sendEngagementNow`; `incomplete` → 400 `Type the watch time and new subscribers first`; no chat → 400 as the existing telegram route says.

- [ ] **Step 1: Write failing tests** for each status and sentence above, including Review Focus 5 (`"654,2"`, `-1`, `12.34`, `"abc"` → 400 and nothing saved; `654.2` and `0` saved), a church-PIN device refused on both admin PUTs (403), a locked device 401 everywhere.
- [ ] **Step 2: Run** `npx vitest run tests/youtubeRoute.test.ts tests/attendanceRoute.test.ts --reporter=dot` — expect FAIL.
- [ ] **Step 3: Implement** following `src/app/api/attendance/channel/route.ts` and `[id]/route.ts`.
- [ ] **Step 4: Run** those and `tests/telegramRoute.test.ts` — expect PASS.
- [ ] **Step 5: Commit** `git commit -m "Routes for the YouTube channel, typed figures and the engagement report"`

### Task 7: Pages and docs

**Files:**
- Modify: `src/app/attendance/page.tsx`, `src/app/attendance/[id]/page.tsx`, `README.md` (setup: `YOUTUBE_API_KEY`, the probe), `PRODUCT.md`, `docs/ui-copy.md` (glossary: `service` now Mixlr or YouTube; `engagement report`), `docs/superpowers/specs/2026-11-11-attendance-design.md` (strike YouTube from Out of scope, point to the new spec), `src/lib/whatsNew.ts` (one entry, id `youtube-attendance-2026-12`)
- Test: `tests/attendancePage.test.tsx` (create if absent, in the style of the repo's other `.test.tsx` files), `tests/whatsNew.test.tsx` if it pins ids

**Interfaces:**
- Consumes: Task 6 response shapes; Task 4 `combinedReport`, `engagementReport`, `engagementReady`, `shownViews`, `shownLikes`.

`/attendance`: a YouTube card beside the Mixlr one (admin: channel field + Save, showing the saved channel's title; without a key, the sentence from Task 6 instead of the field); a report-heading field (admin); the quota sentence when `quotaUntil > now`; `youtube.error` shown like the Telegram error; each service row tagged `Mixlr` or `YouTube`.

Service page (YouTube service): the existing figures; `Views`, `Likes` with "as of <time>"; the hidden-count sentence when on air with no readings; a form with Watch time (hours), New subscribers, Views and Likes (optional overrides), Preacher, Downtime, saved by PATCH; for any service, Preacher and Downtime. "Copy report" copies `combinedReport` built from the service and its partners (reader's zone, as today); when the group has a YouTube service it first GETs that service's `/engagement` so views and likes are fresh. "Copy engagement report" and "Send engagement to Telegram" are disabled until `engagementReady`; copy first GETs `/engagement` for fresh figures, then copies `engagementReport` with `now = Date.now()`; send POSTs. Partners listed as links ("Also on YouTube" / "Also on Mixlr").

- [ ] **Step 1: Write failing tests:** the engagement buttons are disabled until watch time and subscribers are typed; the service row tag reads `YouTube` for a YouTube service; the quota sentence shows when `quotaUntil` is in the future.
- [ ] **Step 2: Run** them — expect FAIL.
- [ ] **Step 3: Implement** pages and docs, using the existing components and classes on these pages.
- [ ] **Step 4: Run** the full suite once: `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build` — all clean (lint: no new warnings).
- [ ] **Step 5: Commit** `git commit -m "Show YouTube on the attendance pages"`
