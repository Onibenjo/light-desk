import { NextResponse } from "next/server";
import { getChannel, getReportHeading, getYouTubeChannel, getYouTubeState, listServices } from "@/db/attendance";
import { loadSetlists } from "@/db/setlists";
import { gate } from "@/lib/sessionGate";
import { toSummary, type AttendanceList } from "@/lib/attendanceView";
import { youtubeKey } from "@/lib/youtube";
import { telegramStatus } from "@/lib/telegramStatus";

export const runtime = "nodejs";

/**
 * GET /api/attendance — this branch's services, newest first, with each one's
 * average and peak. Church PIN: the numbers are the media team's own report,
 * and the people who send it are the people at the desk.
 */
export async function GET() {
  const s = await gate();
  if (s instanceof NextResponse) return s;
  const [channel, entries, setlists, telegram, ytChannel, ytState, reportHeading] = await Promise.all([
    getChannel(s.branchId),
    listServices(s.branchId),
    loadSetlists(s.branchId),
    telegramStatus(s.branchId, s.role === "admin"),
    getYouTubeChannel(s.branchId),
    getYouTubeState(s.branchId),
    getReportHeading(s.branchId),
  ]);
  const names = new Map(setlists.map((l) => [l.id, l.name]));
  const body: AttendanceList = {
    branch: s.branch.name,
    channel,
    admin: s.role === "admin",
    services: entries.map((e) => toSummary(e, e.service.setlistId === null ? null : (names.get(e.service.setlistId) ?? null))),
    telegram,
    youtube: { configured: youtubeKey() !== null, channel: ytChannel && { id: ytChannel.id, title: ytChannel.title }, error: ytState.error, quotaUntil: ytState.quotaUntil },
    reportHeading,
  };
  return NextResponse.json(body);
}
