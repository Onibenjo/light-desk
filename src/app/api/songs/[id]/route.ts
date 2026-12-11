import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { songs } from "@/db/schema";
import { loadSongs } from "@/db/songs";
import { parseSongEdit } from "@/lib/songEdit";
import { gate } from "@/lib/sessionGate";

export const runtime = "nodejs";

const DENIED = "Deleting songs needs the admin PIN";

/** Route params arrive as a promise in this version of Next. */
async function songId(params: Promise<{ id: string }>): Promise<number | null> {
  const id = Number((await params).id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * GET /api/songs/:id — one song with its sections. Church PIN, not admin:
 * /api/songs/all already returns every song's full text to the same reader.
 * It exists so a setlist row can be opened before the whole book has loaded.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await gate();
  if (s instanceof NextResponse) return s;
  const id = await songId(params);
  if (id === null) return NextResponse.json({ error: "That song is gone — search for it again" }, { status: 404 });

  const [song] = await loadSongs(eq(songs.id, id), 1);
  if (!song) return NextResponse.json({ error: "That song is gone — search for it again" }, { status: 404 });
  return NextResponse.json({ song });
}

/**
 * PATCH /api/songs/:id — any unlocked device, church PIN included: the
 * operator who spots a wrong lyric mid-service is rarely the admin, and adding
 * a song was already open to them. Body: { title, author, lyrics }, where
 * lyrics is the textarea with a blank line between sections. Stamps edited_at,
 * which is what keeps a songbook re-import from writing over the correction.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await gate();
  if (s instanceof NextResponse) return s;
  const id = await songId(params);
  if (id === null) return NextResponse.json({ error: "That song is gone — search for it again" }, { status: 404 });

  const parsed = parseSongEdit(await req.json().catch(() => null));
  if (typeof parsed === "string") return NextResponse.json({ error: parsed }, { status: 400 });

  const now = new Date();
  const [row] = await db
    .update(songs)
    .set({ title: parsed.title, author: parsed.author, sections: JSON.stringify(parsed.sections), updatedAt: now, editedAt: now, editedBy: s.branchId })
    .where(eq(songs.id, id))
    .returning({ id: songs.id, guid: songs.guid, source: songs.source });
  if (!row) return NextResponse.json({ error: "That song is gone — search for it again" }, { status: 404 });

  return NextResponse.json({ ok: true, song: { ...row, title: parsed.title, author: parsed.author, sections: parsed.sections } });
}

/** DELETE /api/songs/:id — admin only. A songbook song comes back on the next import. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await gate(DENIED);
  if (s instanceof NextResponse) return s;
  const id = await songId(params);
  if (id === null) return NextResponse.json({ error: "That song is gone — search for it again" }, { status: 404 });

  const [row] = await db.delete(songs).where(eq(songs.id, id)).returning({ id: songs.id });
  if (!row) return NextResponse.json({ error: "That song is gone — search for it again" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
