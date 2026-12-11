import { NextResponse } from "next/server";
import { setReportHeading } from "@/db/attendance";
import { gate } from "@/lib/sessionGate";

export const runtime = "nodejs";

const DENIED = "Setting the report heading needs the admin PIN";

/** PUT /api/attendance/report-heading — { heading } — admin. The name that heads the engagement report; empty means the branch's name. */
export async function PUT(req: Request) {
  const s = await gate(DENIED);
  if (s instanceof NextResponse) return s;
  const body = (await req.json().catch(() => null)) as { heading?: unknown } | null;
  if (typeof body?.heading !== "string") return NextResponse.json({ error: "Enter a heading, or leave it empty for the branch's name" }, { status: 400 });
  const heading = body.heading.trim();
  if (heading.length > 60) return NextResponse.json({ error: "Keep the heading under 60 characters" }, { status: 400 });
  await setReportHeading(s.branchId, heading === "" ? null : heading);
  return NextResponse.json({ ok: true, heading: heading === "" ? null : heading });
}
