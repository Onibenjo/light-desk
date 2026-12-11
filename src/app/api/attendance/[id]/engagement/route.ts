import { NextResponse } from "next/server";
import { findService, getReportHeading, refreshFigures, videoIdOf } from "@/db/attendance";
import { branchesWithTelegram, getTelegramLink } from "@/db/telegram";
import { gate } from "@/lib/sessionGate";
import { sendEngagementNow } from "@/lib/attendanceTelegram";
import { fetchVideos } from "@/lib/youtube";

export const runtime = "nodejs";

const GONE = "That service is gone — go back to Attendance";
const NOT_YOUTUBE = "Only a YouTube service has these figures";

type Context = { params: Promise<{ id: string }> };

async function serviceId(params: Promise<{ id: string }>): Promise<number | null> {
  const id = Number((await params).id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * GET /api/attendance/:id/engagement — the video's views and likes, refreshed
 * from YouTube with one call. If YouTube can't be reached, the stored figures
 * come back with `stale: true`. Church PIN.
 */
export async function GET(_req: Request, { params }: Context) {
  const s = await gate();
  if (s instanceof NextResponse) return s;
  const id = await serviceId(params);
  const entry = id === null ? null : await findService(s.branchId, id);
  if (id === null || !entry) return NextResponse.json({ error: GONE }, { status: 404 });
  if (entry.service.platform !== "youtube") return NextResponse.json({ error: NOT_YOUTUBE }, { status: 400 });

  const videoId = await videoIdOf(s.branchId, id);
  const found = videoId === null ? null : await fetchVideos([videoId]);
  const video = found?.kind === "ok" ? found.value.find((v) => v.id === videoId) : undefined;
  if (!video) return NextResponse.json({ figures: entry.figures, stale: true });
  await refreshFigures(id, video, Date.now());
  return NextResponse.json({ figures: (await findService(s.branchId, id))?.figures ?? entry.figures });
}

/** POST /api/attendance/:id/engagement — sends the engagement report to the branch's Telegram chat now. Church PIN. */
export async function POST(_req: Request, { params }: Context) {
  const s = await gate();
  if (s instanceof NextResponse) return s;
  const id = await serviceId(params);
  const link = (await branchesWithTelegram()).find((b) => b.branchId === s.branchId);
  if (!link) return NextResponse.json({ error: "No Telegram chat is connected — connect one on the Attendance page" }, { status: 400 });
  const result = id === null ? "gone" : await sendEngagementNow(s.branchId, s.branch.name, await getReportHeading(s.branchId), link.chatId, id);
  if (result === "gone") return NextResponse.json({ error: GONE }, { status: 404 });
  if (result === "not-youtube") return NextResponse.json({ error: NOT_YOUTUBE }, { status: 400 });
  if (result === "incomplete") return NextResponse.json({ error: "Type the watch time and new subscribers first" }, { status: 400 });
  if (!result.ok) return NextResponse.json({ error: `Telegram didn't take it: ${result.description}` }, { status: 502 });
  return NextResponse.json({ ok: true, chat: (await getTelegramLink(s.branchId)).chatTitle });
}
