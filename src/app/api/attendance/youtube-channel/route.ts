import { NextResponse } from "next/server";
import { setYouTubeChannel } from "@/db/attendance";
import { gate } from "@/lib/sessionGate";
import { cleanYouTubeChannel, fetchYouTubeChannel, youtubeKey } from "@/lib/youtube";

export const runtime = "nodejs";

const DENIED = "Setting the YouTube channel needs the admin PIN";

/**
 * PUT /api/attendance/youtube-channel — { channel } — admin. Sets which YouTube
 * channel this branch's live attendance is read from; an empty value stops
 * recording it. The channel is looked up on YouTube before it is saved, for
 * the same reason the Mixlr one is: a typo would otherwise fail silently.
 */
export async function PUT(req: Request) {
  const s = await gate(DENIED);
  if (s instanceof NextResponse) return s;

  const body = (await req.json().catch(() => null)) as { channel?: unknown } | null;
  const raw = typeof body?.channel === "string" ? body.channel.trim() : null;
  if (raw === "") {
    await setYouTubeChannel(s.branchId, null);
    return NextResponse.json({ ok: true, channel: null });
  }
  if (!youtubeKey()) return NextResponse.json({ error: "Set YOUTUBE_API_KEY on the server to record YouTube" }, { status: 400 });
  const ref = raw === null ? null : cleanYouTubeChannel(raw);
  if (!ref) return NextResponse.json({ error: "Enter the channel's link or @handle, like @CitizensofLightChurch" }, { status: 400 });

  const result = await fetchYouTubeChannel(ref);
  if (result.kind === "not-found") return NextResponse.json({ error: "YouTube has no channel at that address" }, { status: 400 });
  if (result.kind !== "ok") return NextResponse.json({ error: "Couldn't reach YouTube — try again in a minute" }, { status: 502 });

  await setYouTubeChannel(s.branchId, result.value);
  return NextResponse.json({ ok: true, channel: { id: result.value.id, title: result.value.title } });
}
