import type { Client } from "@libsql/client";
import { hashPin } from "../lib/pinHash.ts";

/**
 * The whole schema as plain DDL, kept free of any client so scripts can create
 * these tables in a brand-new database without pulling in the app's connection.
 * `ensureSchema()` runs this on every boot; the backup/restore scripts run it
 * against whichever database they're pointed at. `applySchema` below takes a
 * real `Client`, but only as a type — a type-only import is erased at build
 * time, so this file still pulls in none of the client's runtime code.
 */
export const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS branches (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    church_pin_hash TEXT UNIQUE, admin_pin_hash TEXT UNIQUE,
    pin_version INTEGER NOT NULL DEFAULT 0, tokens TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL, mixlr_channel TEXT,
    telegram_chat_id TEXT, telegram_chat_title TEXT, telegram_linked_at INTEGER, telegram_error TEXT,
    telegram_code TEXT, telegram_code_expires INTEGER
  );
  CREATE TABLE IF NOT EXISTS verse_cache (
    translation TEXT NOT NULL, book INTEGER NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL,
    text TEXT NOT NULL, source TEXT NOT NULL, fetched_at INTEGER NOT NULL,
    PRIMARY KEY (translation, book, chapter, verse)
  );
  CREATE TABLE IF NOT EXISTS sent_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, label TEXT NOT NULL,
    body TEXT, meta TEXT, created_at INTEGER NOT NULL,
    branch_id INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS sent_log_created_at ON sent_log (created_at);
  CREATE TABLE IF NOT EXISTS songs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, guid TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
    author TEXT, sections TEXT NOT NULL, source TEXT NOT NULL,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, edited_at INTEGER, edited_by INTEGER
  );
  CREATE TABLE IF NOT EXISTS message_sections (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    sort INTEGER NOT NULL, in_service INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, section_id INTEGER NOT NULL REFERENCES message_sections(id),
    title TEXT NOT NULL, parts TEXT NOT NULL, sort INTEGER NOT NULL,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, branch_id INTEGER
  );
  CREATE TABLE IF NOT EXISTS setlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, items TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    branch_id INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER NOT NULL, mixlr_key TEXT NOT NULL,
    title TEXT NOT NULL, started_at INTEGER NOT NULL, ended_at INTEGER,
    scheduled_start INTEGER, scheduled_end INTEGER, setlist_id INTEGER, created_at INTEGER NOT NULL,
    telegram_chat_id TEXT, telegram_message_id INTEGER, telegram_text TEXT, telegram_claimed_at INTEGER, telegram_update_mark INTEGER,
    CONSTRAINT services_once UNIQUE (branch_id, mixlr_key, started_at)
  );
  CREATE INDEX IF NOT EXISTS services_branch_started ON services (branch_id, started_at);
  CREATE TABLE IF NOT EXISTS listener_readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT, service_id INTEGER NOT NULL REFERENCES services(id),
    at INTEGER NOT NULL, listeners INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS youtube_figures (
    service_id INTEGER PRIMARY KEY REFERENCES services(id),
    views INTEGER, likes INTEGER, fetched_at INTEGER,
    views_typed INTEGER, likes_typed INTEGER, watch_hours REAL, new_subscribers INTEGER
  );
`;

/**
 * Columns added after the first release. CREATE TABLE IF NOT EXISTS does nothing
 * to a table that already exists, and SQLite has no ADD COLUMN IF NOT EXISTS, so
 * each one is checked against the live table. Still no migration files to run.
 */
const ADDED_COLUMNS = [
  { table: "songs", column: "edited_at", type: "INTEGER" },
  { table: "songs", column: "edited_by", type: "INTEGER" },
  { table: "setlists", column: "branch_id", type: "INTEGER NOT NULL DEFAULT 1" },
  { table: "sent_log", column: "branch_id", type: "INTEGER NOT NULL DEFAULT 1" },
  { table: "messages", column: "branch_id", type: "INTEGER" },
  { table: "branches", column: "mixlr_channel", type: "TEXT" },
  { table: "branches", column: "telegram_chat_id", type: "TEXT" },
  { table: "branches", column: "telegram_chat_title", type: "TEXT" },
  { table: "branches", column: "telegram_linked_at", type: "INTEGER" },
  { table: "branches", column: "telegram_error", type: "TEXT" },
  { table: "branches", column: "telegram_code", type: "TEXT" },
  { table: "branches", column: "telegram_code_expires", type: "INTEGER" },
  { table: "services", column: "telegram_chat_id", type: "TEXT" },
  { table: "services", column: "telegram_message_id", type: "INTEGER" },
  { table: "services", column: "telegram_text", type: "TEXT" },
  { table: "services", column: "telegram_claimed_at", type: "INTEGER" },
  { table: "services", column: "telegram_update_mark", type: "INTEGER" },
  { table: "services", column: "platform", type: "TEXT NOT NULL DEFAULT 'mixlr'" },
  { table: "services", column: "preacher", type: "TEXT" },
  { table: "services", column: "downtime", type: "TEXT" },
  { table: "services", column: "youtube_seen_at", type: "INTEGER" },
  { table: "branches", column: "youtube_channel", type: "TEXT" },
  { table: "branches", column: "youtube_title", type: "TEXT" },
  { table: "branches", column: "youtube_uploads", type: "TEXT" },
  { table: "branches", column: "youtube_error", type: "TEXT" },
  { table: "branches", column: "youtube_quota_until", type: "INTEGER" },
  { table: "branches", column: "report_heading", type: "TEXT" },
] as const;

/**
 * Indexes over the added columns. Run after the column loop: an old database
 * has no branch_id until then. One active setlist per branch replaces the old
 * one-per-database index. One reading per service per minute
 * (`slotOf`, src/lib/attendance.ts) replaces the old one per five minutes;
 * readings already stored, five minutes apart, all fit it.
 */
const POST_COLUMN_SQL = `
  DROP INDEX IF EXISTS setlists_one_active;
  DROP INDEX IF EXISTS listener_readings_slot;
  CREATE UNIQUE INDEX IF NOT EXISTS listener_readings_minute ON listener_readings (service_id, (at + 30000) / 60000);
  CREATE UNIQUE INDEX IF NOT EXISTS setlists_one_active_per_branch ON setlists (branch_id) WHERE active = 1;
  CREATE INDEX IF NOT EXISTS messages_branch ON messages (branch_id);
  CREATE INDEX IF NOT EXISTS sent_log_branch_created ON sent_log (branch_id, created_at);
`;

/**
 * Today's data becomes branch 1. PINs come from the env the app used before
 * branches existed; unset means null (no PIN yet). OR IGNORE on id 1 makes two
 * instances booting together safe.
 */
async function ensureFirstBranch(client: Client): Promise<void> {
  // Trimmed like the unlock screen trims what is typed; blank after trimming means no PIN.
  const church = process.env.CHURCH_PIN?.trim();
  const admin = process.env.ADMIN_PIN?.trim();
  await client.execute({
    sql: "INSERT OR IGNORE INTO branches (id, name, church_pin_hash, admin_pin_hash, created_at) VALUES (1, ?, ?, ?, ?)",
    args: [process.env.FIRST_BRANCH_NAME ?? "CLC Ilorin", church ? await hashPin(church) : null, admin ? await hashPin(admin) : null, Date.now()],
  });
}

/**
 * True when `e` is SQLite's refusal to add a column that's already there. Two
 * instances can both pass the PRAGMA check before either runs its ALTER — the
 * loser of that race gets this, not a real problem, since the column it wanted
 * now exists either way.
 */
function isDuplicateColumnError(e: unknown): boolean {
  return e instanceof Error && /duplicate column name/i.test(e.message);
}

/**
 * The first release created `messages` as an M2 placeholder (section, title,
 * body, sort) that nothing ever wrote to. CREATE TABLE IF NOT EXISTS would keep
 * that shape forever, so it is dropped here when — and only when — it is still
 * the placeholder and still empty. A placeholder with rows means someone put
 * data there by hand; refusing loudly beats dropping it.
 *
 * Two instances booting at once can both pass the check; the second DROP then
 * finds either nothing (IF EXISTS) or the new, still-empty table, which the
 * SCHEMA_SQL that follows recreates. Nothing with data in it is reachable.
 */
async function replacePlaceholderMessages(client: Client): Promise<void> {
  const info = await client.execute("PRAGMA table_info(messages)");
  if (!info.rows.some((r) => r.name === "body")) return;
  const count = await client.execute("SELECT count(*) AS n FROM messages");
  const rows = Number(count.rows[0].n);
  if (rows > 0) {
    throw new Error(`The messages table still has its old placeholder shape and ${rows} row(s); refusing to drop it. Back it up, empty it, and restart.`);
  }
  await client.execute("DROP TABLE IF EXISTS messages");
}

/** Bring any database — new or years old — up to the schema above. Idempotent. */
export async function applySchema(client: Client): Promise<void> {
  await replacePlaceholderMessages(client);
  await client.executeMultiple(SCHEMA_SQL);
  for (const { table, column, type } of ADDED_COLUMNS) {
    const info = await client.execute(`PRAGMA table_info(${table})`);
    if (info.rows.some((r) => r.name === column)) continue;
    try {
      await client.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    } catch (e) {
      if (!isDuplicateColumnError(e)) throw e;
    }
  }
  await client.executeMultiple(POST_COLUMN_SQL);
  await ensureFirstBranch(client);
}
