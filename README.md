# Lightdesk — CLC Mixlr chat desk

One text box. Type a Bible reference the way you'd say it (`rom 8 28`, `1 cor 13 4-7`, `ps 23`, `john 3 16 amp`) or describe the verse (`walk on snakes and not be bitten`), press **Enter**, and the verse is on your clipboard formatted exactly the way the CLC chat already posts it. Alt+Tab to Mixlr, Ctrl+V, Enter.

Milestone 1: verses. Milestone 2: the message library (the engagement document). Milestone 3: songbook and setlists.

## How it works

- **Reference parsing** is local and instant. Sloppy input is fine; single-chapter books (`jude 24`) and glued forms (`1cor13v4`) work. Anything that isn't a reference goes to the description search.
- **Description search** sends the phrase to an LLM through OpenRouter (Claude Haiku by default; any model via `LLM_MODEL`) and gets back up to 3 candidate references. Press `1`, `2` or `3` to pick. The model never supplies verse text — only the reference.
- **Verse text** comes from, in order: bundled KJV (public domain, offline) → the Turso cache → YouVersion Platform API → API.Bible → BibleGateway page scrape (last resort; see below) → AI-quoted from the model's memory (last-last resort: shown with a red warning, never auto-copied, never cached — the operator must read it and click Copy; `DISABLE_LLM_FALLBACK=1` turns it off). Everything fetched from a real source is cached, so a verse is only ever fetched once.
- **Greek and Hebrew words**: type a word as you hear it (`agape`, `ruach`), paste it in its own script, or type a Strong's number (`G26`, `H7307`). The 14,196 bundled words (5,523 Greek, 7,996 Hebrew, 677 Aramaic) load once from `GET /api/words` and are searched on the device. Only a spelling in `src/data/wordAliases.json` (the words preachers commonly name), a Strong's number or a word pasted in its own script copies at once. Anything else typed lists up to nine candidates, an exact spelling first, and nothing is copied until one is picked; no match goes to the verse lookup. Type an English word (`glory`) and the words it stands for in the word-for-word English are listed first, most-used first (doxa, kavod), each marked `English “glory” · 146×`; KJV endings such as `loveth` and `hath` are understood. The counts are built into `src/data/englishWords.json` by `npm run words:build`. The post is laid out as e-Sword shows a word: `ἀγάπη G26`, then `agapē`, then Strong's pronunciation (`ag-ah'-pay`), then the whole of Strong's text (derivation, definition, KJV usage and any "Compare" or "See" note) on one line; there is no count line. `-` copies lines 1 to 3 only. On the empty box Enter copies it again (or its next part), `-` copies the word only, `1` to `9` pick a candidate and `0` searches verses instead. Copies are logged with kind `word`. No AI is involved. The sources and licences are listed on `/diag`.
- **Words in this verse**: with a verse on screen and the box empty, `.` opens a panel listing the Greek or Hebrew words behind that verse, in the order of the original text, up to nine at a time. Each row has a word-for-word English gloss (`loved`, `he created`), its transliteration, its script and the start of its meaning. Opening the panel copies nothing; `1` to `9` copies that row's word as the usual post, with the reference added to line 1 (`ἀγάπη G26 · John 3:16`). `.` again shows the next nine, `←` and `→` step through the verses of a passage or chapter, **Esc** closes it, and after a pick `.` reopens it on the same verse. The English is STEPBible's gloss, not the wording of the translation on screen, and the panel says so. The article, *kai* ("and"), *de* ("but", "and") and the Hebrew object marker are not listed; other words for "but", such as *alla*, are listed. A word repeated in a verse is listed once. The words are bundled in `src/data/verseWords.json` and served one verse at a time by `GET /api/words/verse`; no AI is involved.
- **Formatting**: line 1 reference, line 2 full translation name, then `28. text` one verse per line. Plain text. Passages longer than `MAX_MESSAGE_CHARS` (default 1000) are split into parts with the header repeated.
- **Keys**: `+` copies the next verse as its own message (not while Words in this verse is open: there `←` and `→` step the panel instead). **Whole passage** re-copies everything looked up in that range. **Chapter** opens the full chapter so you can click any verse. **Esc** clears. `.` opens Words in this verse when the box is empty; inside it `←` and `→` change verse.
- **Log**: everything copied is stored with a timestamp (handover, re-send, and pilot metrics).
- **Messages**: the engagement document — greetings, prayer introductions, the confession, account details, next-service lines, apologies — lives in the 💬 Messages tab and in ⌘K. A one-post message copies on tap; a long one (the confession) sends part by part like a song. Service-order messages go into a setlist beside songs, and a setlist can carry its own text for one service (the date in a next-service line). The library is edited at `/messages` with the admin PIN; an empty library offers **Load starter messages**, seeded from `src/data/messages.seed.json`.
- **Branches**: one deployment serves several church branches. Each branch has its own church PIN and optional admin PIN, and the PIN a device unlocks with decides its branch. With no admin PIN, the branch's church PIN carries admin rights. PINs are 4–32 characters, unique across all branches, and may not equal `NETWORK_PIN`. Service orders and the copy log are per branch; the songbook is shared (any unlocked device can add or edit a song, a branch admin can import or delete, and an edit reaches every branch).
- **Engagement library and branches**: each message is either "All branches" (shared; any branch admin may edit it) or "<branch> only". Shared messages can hold `{key}` tokens such as `{testimonyEmail}`, `{offeringAccounts}` or `{midweekTime}`; the branch's own values are set at `/branch` (Branch settings) and filled in on copy. A message that uses a key the branch hasn't set is not copied, and the operator is told which key. `[DATE]`-style placeholders are still typed by hand.
- **Attendance**: once a branch's Mixlr channel is set at `/attendance` (admin PIN), the server reads the channel's listener count every minute, on the clock, whenever it is live. Each broadcast becomes a service with its own page: the peak of each half hour (a 5:30pm service is reported at 6:00, 6:30, 7:00…, as the media team has always logged it, and 6:00 is the highest count from 5:31 to 6:00, so a rush between two looks is not missed), the average of those, the peak of all readings, the service order used, and **Copy report** for the WhatsApp message. Nobody needs the page open; any church PIN can read it. The count comes from the same public data Mixlr's own channel page loads (`src/lib/mixlr.ts`): no Mixlr account or key, but also no promise from Mixlr that it stays the same, so the reader is defensive and a round that can't be read is skipped, never guessed.
- **Access**: a PIN unlocks a device for a year (cookie). API routes refuse without it. Search endpoints are rate-limited. Changing a branch's PIN locks that branch's devices on their next request; other branches are unaffected.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in what you have; everything is optional locally
npm run dev                  # http://localhost:3000
npm test                     # parser + formatter tests
npm run words:build          # rebuild the word data from scripts/.words-src/ (see Rebuilding the words)
```

With no keys at all you still get KJV and the log (SQLite file `local.db`). With no PIN set the app is open in development only; a production deploy with no PINs stays locked.

### Rebuilding the words

The Greek and Hebrew words (`src/data/words.json`) are built from Strong's dictionaries and STEPBible data, pinned to the commits listed in `SOURCE_FILES` in `scripts/build-words.mts` (licences in `src/lib/wordSources.ts`). To rebuild, download those exact files into the git-ignored `scripts/.words-src/` and run the build:

```bash
mkdir -p scripts/.words-src && cd scripts/.words-src
GH=https://raw.githubusercontent.com
curl -fsSL -o strongsgreek.xml "$GH/morphgnt/strongs-dictionary-xml/d9bfaa0122fd92b908ba6521bf016a3a36fd9294/strongsgreek.xml"
curl -fsSL -o HebrewStrong.xml "$GH/openscriptures/HebrewLexicon/a961acd2be93a96696a3d328b2b01b4ab36d0039/HebrewStrong.xml"
STEP="$GH/STEPBible/STEPBible-Data/5de0a47f35f0fc13dfe1430d104e5db8a4285f9c"
curl -fsSL -o tbesh.txt  "$STEP/Lexicons/TBESH%20-%20Translators%20Brief%20lexicon%20of%20Extended%20Strongs%20for%20Hebrew%20-%20STEPBible.org%20CC%20BY.txt"
AMAL="$STEP/Translators%20Amalgamated%20OT%2BNT"
curl -fsSL -o tagnt1.txt "$AMAL/TAGNT%20Mat-Jhn%20-%20Translators%20Amalgamated%20Greek%20NT%20-%20STEPBible.org%20CC-BY.txt"
curl -fsSL -o tagnt2.txt "$AMAL/TAGNT%20Act-Rev%20-%20Translators%20Amalgamated%20Greek%20NT%20-%20STEPBible.org%20CC-BY.txt"
curl -fsSL -o tahot1.txt "$AMAL/TAHOT%20Gen-Deu%20-%20Translators%20Amalgamated%20Hebrew%20OT%20-%20STEPBible.org%20CC%20BY.txt"
curl -fsSL -o tahot2.txt "$AMAL/TAHOT%20Jos-Est%20-%20Translators%20Amalgamated%20Hebrew%20OT%20-%20STEPBible.org%20CC%20BY.txt"
curl -fsSL -o tahot3.txt "$AMAL/TAHOT%20Job-Sng%20-%20Translators%20Amalgamated%20Hebrew%20OT%20-%20STEPBible.org%20CC%20BY.txt"
curl -fsSL -o tahot4.txt "$AMAL/TAHOT%20Isa-Mal%20-%20Translators%20Amalgamated%20Hebrew%20OT%20-%20STEPBible.org%20CC%20BY.txt"
git hash-object *   # compare with the blob ids in SOURCE_FILES
cd ../.. && npm run words:build
```

The build writes two files from the same downloads: `src/data/words.json` (the words) and `src/data/verseWords.json` (for every verse of the KJV, the Greek or Hebrew words behind it, as `[gloss, id]` pairs, one line per book). Its chapters and verses are numbered as the source numbers the KJV, which is how `src/data/kjv.json` numbers them (a test checks every chapter's length). The KJV's notes after Paul's letters and Hebrews ("Written to the Romans from Corinthus…") are not scripture and are left out. The verse lists use the STEPBible English gloss only, and leave out the article, *kai* ("and"), *de* ("but", "and") and the Hebrew object marker. For the New Testament a word is listed when the KJV's text has it; for the Old Testament, the text the translators use (Leningrad with the Qere).

### Rebuilding the KJV text

`src/data/kjv.json` is the King James text and nothing else: no margin notes, psalm titles, Psalm 119 letter headings or epistle subscriptions, in standard numbering. It is rebuilt by `npm run kjv:build` from the previous file (read from git at the commit pinned in `scripts/build-kjv.mts`) and two public KJV texts, downloaded into the git-ignored `scripts/.words-src/kjv/`: `scrollmapper/bible_databases`, `formats/json/KJV.json` at commit `59b18c5af5845728c275d5b7178ad0d024172b1f` (saved as `scrollmapper/KJV.json`), and the whole of `aruljohn/Bible-kjv` at commit `a9aa4e55afbb3e095f57e4b14cd1f22c5ee8d7c9` (saved as `aruljohn/`, one JSON file per book plus `Books.json`); both MIT. The build checks each file's git blob id, and fails unless every verse's letters equal one of the two reference texts' (letters only, ignoring case and punctuation). The one named exception is Joshua 19:2: the previous file reads "Beersheba, or Sheba, and Moladah," (as some printings do) where both references read "and Sheba", so its previous reading is kept whole. The wording is the previous file's for every verse it had. The build takes a verse from a reference text (aruljohn's, and scrollmapper's has the same letters) in 8 verses only: 6 that the previous file lacked, 1 (1 Samuel 20:42) that it held in two pieces with a margin note between them, and Revelation 13:1, whose first clause the previous file had put at the end of 12:18. Everywhere else the reference texts only say where each verse ends.

```bash
mkdir -p scripts/.words-src/kjv && cd scripts/.words-src/kjv
GH=https://raw.githubusercontent.com
mkdir scrollmapper && curl -fsSL -o scrollmapper/KJV.json "$GH/scrollmapper/bible_databases/59b18c5af5845728c275d5b7178ad0d024172b1f/formats/json/KJV.json"
git clone https://github.com/aruljohn/Bible-kjv.git aruljohn-repo && git -C aruljohn-repo checkout a9aa4e55afbb3e095f57e4b14cd1f22c5ee8d7c9 && mkdir aruljohn && cp aruljohn-repo/*.json aruljohn/ && rm -rf aruljohn-repo
cd ../../.. && npm run kjv:build
```

## Deploy (Vercel + Turso)

1. **Turso**: `turso db create lightdesk` → `turso db show lightdesk --url` and `turso db tokens create lightdesk`. Put them in `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`. Tables are created on first request; no migration step.
2. **Vercel**: import the GitHub repo, add the environment variables from `.env.example`, deploy. Node runtime is used for API routes (cheerio + libsql).
3. **PINs and secrets**:
   - `SESSION_SECRET` (any long random string) is required in production: without it no device can unlock, because sessions are refused rather than signed with a known default. Changing it logs every device out.
   - `CHURCH_PIN` (give to the media lead) and optional `ADMIN_PIN` only seed branch 1 on first boot, when the database has no branch. After that, PINs are changed at `/branches`. Devices unlocked before the upgrade stay unlocked. Keep both set: they seed branch 1 on first boot and keep pre-upgrade devices unlocked; changing them later does not change branch 1's PINs (use `/branches`). `FIRST_BRANCH_NAME` (default "CLC Ilorin") names branch 1 on that first boot only.
   - `NETWORK_PIN` opens `/branches`, where you add a branch, rename it or change its PINs. It is typed into the page each visit and never stored; keep it off church devices. It must be at least 12 characters, otherwise `/branches` stays closed. Wrong guesses are capped at 10 a minute per client and 30 a minute across all clients; like the unlock caps, these counts are per server instance.
   - A production deploy with no PINs stays locked.
   - Rolling back to the pre-branch build is only safe before a second branch is live: the old build recreates a single global active-service-order index and would mix branches' data.
   - PIN hashes are unsalted SHA-256 and are included in database backups, so treat backups as secret.
   - **Attendance round.** In Docker (Coolify) the server process runs the one-minute round itself; there is nothing to set, and `ATTENDANCE_TIMER=off` turns it off (for a second instance on the same database). On Vercel no process stays up between requests, so the built-in timer is skipped: set `CRON_SECRET` (16 characters or more) and have a scheduler call `POST /api/attendance/tick` every minute with `Authorization: Bearer <CRON_SECRET>` (Mixlr is read every round, YouTube on the rounds at :00, :05, :10…). Run one or the other, not both: a second Mixlr reading in the same minute is dropped, but YouTube's daily allowance would be spent twice. The server must be able to reach `apicdn.mixlr.com`.
   - **Telegram reports (optional).** Make a bot with @BotFather and set its token as `TELEGRAM_BOT_TOKEN`. Then an admin opens Attendance, chooses **Connect Telegram**, and sends the code it shows to the bot from the group (or their own chat) that should get the reports. While a service is live the figures so far are posted there every half hour; the full report is posted when it ends, and edited if the service comes back on air. Times in it are Lagos time; `ATTENDANCE_TIMEZONE` (an IANA name like `Europe/London`) changes that. The server must be able to reach `api.telegram.org`. Without the token the feature stays hidden.
   - **YouTube attendance (optional).** Make a free Google Cloud project, enable the YouTube Data API v3, create an API key and set it as `YOUTUBE_API_KEY` (step by step: [docs/youtube-api-key.md](docs/youtube-api-key.md)). Then an admin opens Attendance and enters the branch's YouTube channel (a link or @handle). To check the key and the channel before a service, run `npm run youtube:probe -- @handle` while the channel is live. Without the key the YouTube card on Attendance asks for it and nothing is polled. Each branch with a channel uses about 600–900 of the 10,000 free daily quota units, so one key serves roughly ten branches; don't run both the in-process timer and a cron call, which doubles that.
4. On the church laptop: open the URL in Chrome, enter the PIN once, then Chrome menu → *Install Lightdesk* so it opens as its own window next to Mixlr.

## Staging copy (for testers)

Run a second Coolify app from the `staging` branch, with its own domain and its own `/data` volume, so testers never touch the live desk.

- **Its own data:** leave `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` unset (it uses the SQLite file on its volume), or point them at a separate Turso database. Never at production's.
- **Its own secrets:** a new `SESSION_SECRET`, test `CHURCH_PIN` / `ADMIN_PIN`, and a different `NETWORK_PIN`.
- **`ENV_LABEL=Staging`:** shows a "Staging · not the live desk" pill at the top of every page and puts the label in the tab title. It is read at runtime, so it needs no rebuild; leave it unset in production.
- **Content:** it starts empty. Seed it with `scripts/db-backup.mts` and `scripts/db-restore.mts` as in the Dockerfile notes, from production or from your own `local.db`.

## Verse source keys

| Env | Where | Notes |
| --- | --- | --- |
| `YOUVERSION_APP_KEY` | https://developers.youversion.com | Free for non-commercial use. Translations are enabled per app key — after approval call `GET https://api.youversion.com/v1/bibles?all_available=true` with header `X-YVP-App-Key` and confirm NKJV/AMP/AMPC/NLT/TPT are listed; if the numeric ids differ from `src/lib/translations.ts`, override with `YOUVERSION_IDS=NKJV=114,NLT=116,…`. |
| `APIBIBLE_KEY` | https://scripture.api.bible | Free key; licensed translations need a request. Set the bible ids with `APIBIBLE_IDS=NKJV=<id>,…` (from `GET /v1/bibles`). KJV id is pre-filled. |
| `LLM_API_KEY` (+ `LLM_MODEL`) | https://openrouter.ai/keys | Description search only. OpenRouter is the default provider: one key, any model, prepaid credits act as a spend cap. Default model `anthropic/claude-haiku-4.5`; `meta-llama/llama-3.3-70b-instruct:free` runs on the free tier (50 req/day, 1,000/day once you have bought $10 of credits). `LLM_PROVIDER=anthropic` or `openai` (any OpenAI-compatible host, including a local Ollama) are also supported — see `src/lib/llm.ts`. A Sunday of searches costs a few cents. |
| `DISABLE_GATEWAY_FALLBACK=1` | — | Switches the scraper off. |

### About the BibleGateway fallback

`src/lib/sources.ts → fromBibleGateway` fetches the same page URL the volunteers already use (`/passage/?search=exo 14.13-16&version=NLT`) and reads the `span.text.Book-Ch-V` spans. It is not an API, it is against BibleGateway's terms of use, and it will break whenever they change their markup. It is tried **only** after both APIs fail, the UI shows an amber "BibleGateway fallback" label when it was used, and every result is cached so the same verse is never scraped twice. It could not be exercised from the sandbox this was built in (BibleGateway answered 403 there), so treat the selectors as best-effort until tested from the church laptop. Remove it before ever making the repo public.

## Layout

```
src/app/page.tsx          the desk UI (client)
src/app/unlock/page.tsx   PIN screen
src/app/api/*             passage, chapter, find-verse, log, unlock
src/proxy.ts              PIN gate (cookie check) for every route
src/lib/reference.ts      sloppy-reference parser
src/lib/format.ts         chat formatting + splitting
src/lib/sources.ts        KJV → cache → YouVersion → API.Bible → BibleGateway
src/lib/findVerse.ts      description → candidates
src/lib/llm.ts            provider switch (Anthropic / OpenAI-compatible)
src/lib/books.ts          66 books, aliases, USFM/OSIS codes
src/lib/translations.ts   codes, names, API ids
src/db/schema.ts          verse_cache, sent_log, songs, message_sections, messages, setlists, services, listener_readings
src/app/attendance/       the attendance record: the list of services, and one service's page
src/lib/mixlr.ts          reads a Mixlr channel's public data: live or not, listener count
src/lib/attendance.ts     half-hour peaks, average, peak, the WhatsApp report
src/lib/attendancePoll.ts the one-minute round; started by src/instrumentation.ts
src/db/attendance.ts      services and readings; what makes a reading belong to a service
src/app/messages/page.tsx the message library editor (admin)
src/lib/messageEdit.ts    what a message may hold; messageSearch.ts, messageLibrary.ts beside it
src/data/kjv.json         KJV text, public domain
src/data/words.json       Greek, Hebrew and Aramaic words with Strong's meanings (built by scripts/build-words.mts)
src/data/verseWords.json  the words behind each KJV verse, as word-for-word glosses (built by scripts/build-words.mts)
src/data/wordAliases.json hand-kept spellings preachers use for a word
src/lib/wordSources.ts    the data sources and licences credited on /diag
tests/                    vitest
```

## Still to do

- Calibrate the Mixlr message limit (paste one long block and see) and set `MAX_MESSAGE_CHARS`.
- Confirm YouVersion / API.Bible translation ids once keys are approved.
- M3: songbook, WhatsApp set import, quick-add.
