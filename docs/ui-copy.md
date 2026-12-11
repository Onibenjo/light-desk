# Lightdesk interface copy

The words the interface uses, so every screen says the same thing the same way. This covers the app's own words only. Message text in the library and verse text are the church's and the Bible's; they are never edited to fit this sheet.

## Who is reading

- **During a service**: one media volunteer at the church laptop, listening to the pastor and pasting into Mixlr. Under time pressure, glancing, not reading. The fewest words that still say what happened and what to press.
- **The night before**: the same team on a phone, preparing setlists and the library. Calmer, but on a small screen with no keyboard shortcuts.

## Voice

- Plain, short, second person, sentence case. Say what happened, then what to do: "Copied Romans 8:28 (NKJV) — paste in Mixlr".
- An em dash with spaces (" — ") joins a fact to its instruction in toasts and errors. No hyphen-as-dash.
- Contractions: can't, couldn't, didn't, isn't.
- Loud only when the text on screen might be wrong (the AI-quoted verse). Everything else stays calm; errors are not alarms.
- Device-neutral verbs. Never "tap" or "click" in text that both a laptop and a phone can show. "Choose", "try again", "press" only for a named key.
- Correct plurals every time: "1 song", "2 songs", "1 part".
- No jokes, no exclamation marks, no "Oops".

## Terms

| Use | Means | Don't use |
|---|---|---|
| desk | the main screen with Verses, Songs, Engagement | home, dashboard |
| how it works | the panel that opens on a device new to the desk and explains the copy-and-paste loop; "Help" where a phone header has no room for the full label | tour, onboarding, tutorial, getting started |
| copy | what the app does: puts text on the clipboard | send (the app does not send anything) |
| paste in Mixlr | what the operator does next | post it, send it |
| verse, passage, chapter | Bible text; a passage is a range | |
| word | a Greek or Hebrew word that was looked up | term |
| word for word | the English beside each word in Words in this verse: one English word or phrase for one Greek or Hebrew word, so it may differ from the translation on screen | interlinear, concordance, lexicon |
| meaning | a word's short definition, shown in the candidate list and in Words in this verse | definition, gloss |
| entry | the whole of Strong's text for a word (derivation, definition, KJV usage and any note), copied as the last line of its post. "meaning" stays the short definition shown in lists | article |
| song | a songbook entry | track, hymn |
| section | one numbered part of a song, copied as one Mixlr post | verse (ambiguous with Bible verses), slide |
| message | one entry in the engagement library | announcement (that is one section of the library) |
| part | one Mixlr post of a message or a long passage | post (as a noun), chunk |
| engagement library, library | the engagement document, edited at /messages | message library, engagement document (in the UI) |
| Engagement | the tab holding the library. Never "Messages": in church speech "the message" is the sermon, so the old label sent operators to the wrong tab | messages, engage |
| section (of the library) | a group of messages, e.g. Apologies | category, group |
| service order | the order of service: the songs and messages for one service, in order | setlist, playlist, running order |
| active service order | the one shown at the top of Songs and Engagement | active setlist, current, live |
| edited for this service | a service-order item whose text differs from the library | override, custom |
| pin, pinned | the one song section kept for quick copying again (the chorus) | favourite |
| log | everything copied, by day | history |
| verse sources | the Bible text providers; the diagnostics page | diag, config |
| lock, locked, unlock | the PIN gate | log in, sign in, session |
| church PIN, admin PIN | the two PINs of a branch | password, passcode |
| branch | one church location using the desk, with its own PINs, service orders and log. The name shown is the branch's own, e.g. CLC Ilorin | church (ambiguous with the denomination), site, campus, tenant |
| Branch settings | the page at /branch where a branch sets its own values (emails, accounts, service times) for `{key}` tokens in shared messages | profile, config |
| All branches / `<name>` only | who can use a library message: every branch (shared; any branch admin may edit it), or only the named branch | public, private, global, local |
| attendance | the record of how many people listened on Mixlr or watched on YouTube at each service; the page at /attendance | analytics, stats, metrics |
| service | one broadcast on the branch's Mixlr or YouTube channel, as attendance records it. Named by its Mixlr or YouTube title; tagged `Mixlr` or `YouTube` | event, stream, broadcast (in the UI), session |
| listeners, listening | the people Mixlr counts on the channel at one moment | users, viewers, online, audience |
| reading | one listener count at one time. "Half-hour reading" for the ones the report uses | sample, data point, poll, log entry |
| average, peak | the mean of a service's half-hour readings; the highest of all its readings | mean, max, high |
| on air, live | the channel is broadcasting now. "On air now" labels the service being recorded; "live" describes the channel, as Mixlr does | streaming, online |
| Mixlr channel | where a branch broadcasts, written as its address: clc-ilorin.mixlr.com | stream, account, page, slug |
| report | the attendance text copied for WhatsApp | summary, export |
| engagement report | the YouTube figures (views, watch time, subscribers, likes) copied for WhatsApp or sent to Telegram, headed with the branch's report name | analytics, stats report |
| network PIN | the PIN that opens /branches to add or rename a branch and change its PINs | super admin PIN, master PIN |

The interface never says "concordance" or "lexicon". "Strong's" appears only as the name of the source.

"Post" may appear once as an explanation of what a part is ("each part is one post in the Mixlr chat"). Everywhere else the noun is "part".

The code does not follow this sheet. Identifiers, files, routes and API paths stay `setlist` and `messages` (`/setlists`, `SetlistBar`, `/api/messages`); only what the operator reads says "service order" and "Engagement". Renaming both at once would have made the diff unreadable and the URLs people have bookmarked dead, and the code words are not wrong — they are just not the operator's.

## Recurring labels

| Situation | Label |
|---|---|
| Opening or closing how it works | How it works, beside a ? icon (the icon alone under sm, named "How the desk works" for screen readers) |
| Back from a secondary page | ← Desk |
| Back from an open song / message | ← Songs, ← Engagement |
| Retry after a failure | Try again |
| Unlock link, church | Enter the PIN |
| Unlock link, admin | Enter the admin PIN |
| Unlock button on /unlock | Unlock this device |
| Two-press delete, armed | Confirm delete |
| Clipboard refused | Couldn't copy — try again |
| Page titles (h1) | Log · Verse sources · Engagement library · Service orders · Paste setlist · Import a songbook · Attendance |
| Back from one service | ← Attendance |
| Copying the attendance report | Copy report; then "Copied the attendance report — paste in WhatsApp" |
| Opening the command palette from the header | Search, with the chord beside it (⌘K on a Mac, Ctrl+K elsewhere) |
| Pasted setlist read by the fallback parser | Read without AI; check the grouping. |
| Pasted setlist with no songs | Couldn't find any songs |
| Pasted order that will overwrite one | This will replace the existing order |
| Songs left out of a saved order | Not in song bank yet |
| Copying only the first three lines of a word's post (without the entry) | Copy word only |
| Sending a typed word to the verse lookup instead | Search verses for “…” instead (the word in the quotes) |
| A candidate found through its English | English “…” · N× (the word-for-word English, and how often it stands for that word) |
| Panel listing the Greek or Hebrew words behind the verse on screen | Words in this verse |
| Showing the next nine words in that panel | Next nine |
| Stepping that panel to the verse before or after | Previous verse, Next verse (beside ← and →); the result card's own Next verse (beside +), which copies the next verse, is off while the panel is open |
| The line under the panel's words | English here is word for word, so it may differ from your translation. |
| Words in this verse for a reference that does not exist | That verse isn't in the Bible — check the reference |
| Examples under the verse box before a lookup | Try (they fill the box; they never look up or copy) |

## States

- **Error**: what failed, why when known, what to do. "Couldn't load the log. This device is locked — enter the church PIN again." Never an internal code, never a raw server word.
- **Empty**: distinguish first use ("No setlists yet"), no results ("No song has all of those words"), and failure (an error, never an empty message).
- **Loading**: name the operation. "Loading the log…", not "Loading…".
- **Success**: brief, and only mention the next step when it changes what the operator does.

## Accuracy

Claims about where text comes from must match `src/lib/sources.ts`: bundled KJV, cache, YouVersion, API.Bible, a BibleGateway fallback, and a last-resort AI-quoted text that is marked in red and never copied automatically.
