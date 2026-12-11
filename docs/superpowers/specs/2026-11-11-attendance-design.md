# Mixlr attendance — design

Decided 2026-11-11. A subteam logs how many people are listening on Mixlr every
half hour of a service (a 5:30pm service: 6:00, 6:30, 7:00, 7:30… until it
ends), averages the numbers, and sends them on WhatsApp. Lightdesk now takes
those numbers itself and keeps them.

## Decisions

- **Where the number comes from.** Mixlr's channel page loads one public JSON
  document, `https://apicdn.mixlr.com/v3/channel_view/<channel>`, which says
  whether the channel is live and carries the current broadcast's
  `listener_count`, its start, and the scheduled event it belongs to (title,
  `starts_at`, `ends_at`). No account or key. It is undocumented, so the
  parser checks every field and reads anything unexpected as off air; a round
  that cannot reach Mixlr is skipped, not recorded as off air.
- **Who reads it.** The server, every five minutes on the clock (:00, :05…),
  whether or not anyone has the page open. In Docker a timer started from
  `src/instrumentation.ts` runs the round; on Vercel, or by choice, a scheduler
  calls `POST /api/attendance/tick` with `CRON_SECRET`. Both can run: one
  reading per service per five-minute slot is enforced by a unique index, and
  a new service by another. When two readings land in one slot, the one
  nearer the five-minute mark stays.
- **Half-hour readings, not half-hourly polling.** Readings every five minutes
  give the peak and survive a missed round. The report picks the reading
  nearest each half hour (within six minutes). The first half hour is 30
  minutes after the scheduled start when Mixlr's schedule is within an hour of
  the real start, else after the real start, rounded to the half hour. While
  a service is on air, no half hour later than now is reported. The
  average is of the half-hour readings (the team's own method); a service too
  short to have one averages every reading and says so. The peak is the
  highest of all readings.
- **A service is a Mixlr event.** Readings belong to `event:<id>`, or
  `broadcast:<uid>` for an unscheduled broadcast. A dropped broadcast that
  comes back under the same event within three hours is the same service; an
  event reused on another day is a new one. A service ends at its last
  reading once the channel is off air, or Mixlr says the channel is gone, or
  the branch's channel is cleared or changed.
- **Per branch.** Each branch has its own Mixlr channel
  (`branches.mixlr_channel`, set at `/attendance` with the admin PIN, checked
  against Mixlr before it is saved, and only an admin-PIN device is offered
  the form). Ilorin (`clc-ilorin`) is the first to be set, by an admin after
  deploy; another branch is one setting away.
- **Tied to the service order.** A new service is linked to the branch's
  active service order as it goes live; the operator can change or clear the
  link on the service's page (church PIN). The link is a plain id, so deleting
  a service order is never blocked by an old service.
- **Who can see it.** Any device unlocked with the branch's church PIN reads
  the record. Setting the channel and deleting a service (a sound check that
  went out) need the admin PIN.
- **The report.** "Copy report" puts the WhatsApp text on the clipboard in
  the team's format (changed 2026-11-15): the title, the day and branch, then
  MIXLR ALL STATS (each half hour's figure), AVERAGE STATS and HIGHEST STATS
  (the highest half hour, as "8:30 AM - 9:00 AM = 41"). A half hour's range
  ends at its mark. A service too short for a half hour averages every reading
  and gives the peak reading's time.
- **Kept.** `services` and `listener_readings` are in the backup tables; like
  the log, they cannot be rebuilt after the fact.

- **Telegram (added 2026-11-12).** With `TELEGRAM_BOT_TOKEN` set, an admin
  connects a chat by sending the bot a one-time code (eight characters,
  30 minutes) from it; the bot is asked for its messages only while a code is
  waiting. When a service ends, its report goes to that chat once (a claim on
  the service row stops two pollers both posting it) inside a code block, so
  a tap copies it with WhatsApp's asterisks. If the service comes back on air
  the message is edited to say so, and edited again when it ends. Services
  that ended before the chat was connected, or more than 12 hours ago, are
  not posted; the service page has "Send to Telegram" for those. Report times
  are in `ATTENDANCE_TIMEZONE`, default Africa/Lagos, since the server has no
  reader's zone. A failed post shows on /attendance and is retried each round.
- **Half-hour updates (added 2026-11-15).** While a service is live, the
  latest half hour ("Title / day · branch / Mixlr Stats / 8:00 AM - 8:30 AM =
  31") is posted as a new message once a reading at or after the mark is in.
  `services.telegram_update_mark` records the last mark posted, so each goes
  out once and a failed post is retried; after downtime only the latest mark
  is posted. Services that ended before the chat was connected get no
  automatic posts.
- **Naming a service order after Mixlr (added 2026-11-12).** The service
  order forms offer "Use Mixlr title": the event on air now, else the next
  scheduled event starting within a week (Mixlr keeps long-past events in
  `upcoming_events`). Never applied without a click. Service order names now
  allow 120 characters, so Ilorin's "Topic || Midweek Service || date" titles
  fit whole.

## Out of scope (later, if wanted)

- Sending the report to WhatsApp automatically.
- ~~Counts from other platforms (YouTube, Facebook) beside Mixlr.~~ YouTube was added in 2026-12; see `2026-12-11-youtube-attendance-design.md`. Facebook is still out.
- Editing a reading by hand, or entering a service Mixlr did not broadcast.
- Charts across services (attendance by week, by service type).
