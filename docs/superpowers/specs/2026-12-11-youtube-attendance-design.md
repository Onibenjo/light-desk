# YouTube attendance — design

Decided 2026-12-11. Some services and special programs go out on YouTube Live,
alone or beside Mixlr, and the team keeps a record of those too: viewers at
each half hour, the average and highest, and after the service an engagement
report (views, watch time, new subscribers, likes, preacher). Lightdesk now
records YouTube the way it records Mixlr (see
`2026-11-11-attendance-design.md`), and builds both reports.

Rule for what Lightdesk fetches: only what is free with a plain API key.
Anything that would need the channel owner's Google sign-in is typed in.

## Decisions

- **Where the numbers come from.** The YouTube Data API v3 with one server
  key, `YOUTUBE_API_KEY`. `videos.list` (1 unit) gives a live video's
  `liveStreamingDetails.concurrentViewers` and its public `viewCount` and
  `likeCount`. The live chat count is not among them (see Open risks). The free
  allowance is 10,000 units a day per Google Cloud project; no card is asked
  for at this use. Watch time and new subscribers come only from the YouTube
  Analytics API, which needs the owner's sign-in (an "unverified app" screen,
  or a new sign-in every 7 days in testing mode), so they are **typed in**.
  Google warns that `concurrentViewers` may differ a little from the number
  YouTube shows.
- **Per branch.** Each branch may have a YouTube channel
  (`branches.youtube_channel`), set at `/attendance` with the admin PIN from a
  channel link or `@handle`. Lightdesk looks it up (`channels.list`,
  `forHandle` or `id`, 1 unit) before saving, and stores the channel's uploads
  playlist (`branches.youtube_uploads`). Without `YOUTUBE_API_KEY` the form
  says the key is missing and nothing is polled; Mixlr is unaffected.
- **Finding the stream.** Each five-minute attendance round, for each branch
  with a channel: `playlistItems.list` on the uploads playlist (5 newest,
  1 unit), then one `videos.list` for those ids (1 unit). A video whose
  `liveBroadcastContent` is `live` is on air. About 600 units a day per branch
  while idle. Proved first against the real channel (see Open risks); the
  fallback is the channel's `/live` page, which needs no key.
- **A service is a YouTube video.** The existing `services` table gains
  `platform` (`mixlr` or `youtube`; existing rows are `mixlr`). A YouTube
  service's key is `youtube:<videoId>`. A stream that drops and comes back on
  the same video is the same service, by the Mixlr rule (within three hours).
  It ends at its last reading once the video is no longer live, or the
  branch's channel is cleared or changed. Two live videos at once are two
  services. Its title is the video's title.
- **Readings.** While live, each round stores `concurrentViewers` in
  `listener_readings`, under the same one-per-five-minute-slot rule. The
  half-hour figures, average and highest are picked exactly as for Mixlr. A
  live video without `concurrentViewers` (the count is hidden) stores no
  reading, and the service page says "viewer count hidden on YouTube".
- **Engagement figures.** `youtube_figures` (one row per YouTube service):
  `views`, `likes`, `fetched_at` (automatic), `views_typed`, `likes_typed`
  (an override from Studio, if typed), `watch_hours` (one decimal),
  `new_subscribers` (whole number). Views and likes are refreshed every round
  while live and for 24 hours after the end (they keep rising: 4,923 at the
  end, 5,084 hours later), and fetched fresh whenever a report is copied or
  sent. A video made private or deleted keeps its last figures.
- **Typed on the service's page** (church PIN): watch time (hours), new
  subscribers, views and likes overrides (YouTube services only), and on any
  service `preacher` and `downtime` (new `services` columns; trimmed, at most
  120 characters). Downtime is free text copied as typed, e.g.
  "1 h (4 issues)": it counts problems YouTube's figures cannot show (audio
  issues, sound out of sync, video lagging or missing).
- **Grouping.** A Mixlr service and a YouTube service of one branch belong
  together when they are linked to the same service order and their times
  overlap. Every new service is linked to the branch's active service order
  as it goes live, as today; the link can be changed on the service's page.
  A service with no partner stands alone.
- **Report 1, combined** ("Copy report"; posted to Telegram). Today's Mixlr
  report unchanged, then the YouTube sections in the same layout, then
  engagement, then downtime if typed. A YouTube-only group omits the Mixlr
  sections; a Mixlr-only group is today's report, plus downtime if typed.

  ```
  Freedom Conference Day 2 | Evening Session
  Thu 10 Dec 2026 · CLC Global

  MIXLR ALL STATS
  76, 117, 125, 112

  AVERAGE STATS
  108

  HIGHEST STATS
  7:30 PM - 8:00 PM = 125

  YOUTUBE ALL STATS
  524, 656, 787, 785

  AVERAGE STATS
  688

  HIGHEST STATS
  7:30 PM - 8:00 PM = 787

  YOUTUBE ENGAGEMENT
  Views - 2900
  Likes - 236

  Downtime: 1 h (4 issues)
  ```

  The title and day come from the group's earliest service; the day keeps
  today's report's short form (`formatDay`), so a Mixlr-only report does not
  change. A YouTube
  service too short for a half hour follows the Mixlr rule.
- **Report 2, YouTube engagement** ("Copy engagement report", "Send to
  Telegram"). Disabled until watch time and new subscribers are typed.

  ```
  Good evening, Sirs and Mas

  Freedom On Air CLC YouTube Live Stream Engagement Statistics

  Freedom Conference Day 2 | Evening Session || Thursday, 10th December 2026

  Preacher: Apostle Segun Obadje

  • Statistics:
  Views - 5084
  Watch Time - 2356.6 hours
  Subscribers - 13
  Likes - 244
  ```

  The day here is the team's long form, "Thursday, 10th December 2026".
  The greeting follows the time of copying in `ATTENDANCE_TIMEZONE`: morning
  before 12:00, afternoon before 16:00, evening after. The heading's first
  words are `branches.report_heading`, set at `/attendance` with the admin
  PIN, defaulting to the branch's name. The Preacher line is left out when
  none is typed. A typed override wins over a fetched view or like count.
- **Telegram.** The combined report posts once every service in the group has
  ended (Mixlr ends 9:00, YouTube 9:10 → posted at 9:10), claimed on the
  group's earliest service row; the back-on-air edits apply to the group.
  Half-hour updates while live carry each platform that is on air:
  `Mixlr Stats / 8:00 PM - 8:30 PM = 117 / YouTube Stats / 8:00 PM - 8:30 PM
  = 656`. The engagement report is sent only by the operator's Send button.
- **Failures.** A round that cannot reach YouTube, or gets an answer it does
  not understand, is skipped for YouTube, not recorded as off air. When the
  daily allowance is used up (`quotaExceeded`), YouTube is skipped until
  midnight Pacific time and `/attendance` says "YouTube's daily allowance is
  used up — counts resume after midnight Pacific time"; missing half hours
  stay gaps. Every field of YouTube's answer is checked; anything unexpected
  reads as not live.
- **Kept.** `youtube_figures` joins the backup tables beside `services` and
  `listener_readings`: it cannot be rebuilt afterwards.

## Open risks

- **Does a live stream appear in the uploads playlist as soon as it starts?**
  To prove against the real channel before anything else is built. If not,
  read the channel's `/live` page instead.
- **Chats.** The Stream Finished card's "Total chats" is not in the Data API's
  video statistics; it is not in either report, so it is not fetched.
- **API views vs Studio views.** `viewCount` may lag or differ from Studio's
  figure; the typed override covers it.

## Out of scope (later, if wanted)

- Watch time and subscribers fetched with the owner's Google sign-in.
- Facebook, or any platform beside Mixlr and YouTube.
- Charts across services.
- Sending reports to WhatsApp automatically.
