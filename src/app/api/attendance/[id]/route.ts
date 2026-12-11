import { NextResponse } from "next/server";
import { deleteService, findService, getReportHeading, groupOf, linkSetlist, saveTyped, type TypedFields } from "@/db/attendance";
import { loadSetlists } from "@/db/setlists";
import { gate } from "@/lib/sessionGate";
import { figures, type ServiceDetail } from "@/lib/attendanceView";
import { telegramStatus } from "@/lib/telegramStatus";
import { reportTimeZone } from "@/lib/telegram";

export const runtime = "nodejs";

const GONE = "That service is gone — go back to Attendance";
const DENIED = "Deleting a service needs the admin PIN";

/** Route params arrive as a promise in this version of Next. */
async function serviceId(params: Promise<{ id: string }>): Promise<number | null> {
  const id = Number((await params).id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

type Context = { params: Promise<{ id: string }> };

/** GET /api/attendance/:id — one service: every reading, the half-hour ones, the average and peak, and the service order used. */
export async function GET(_req: Request, { params }: Context) {
  const s = await gate();
  if (s instanceof NextResponse) return s;
  const id = await serviceId(params);
  const entry = id === null ? null : await findService(s.branchId, id);
  if (!entry) return NextResponse.json({ error: GONE }, { status: 404 });

  const [setlists, telegram, group, reportHeading] = await Promise.all([loadSetlists(s.branchId), telegramStatus(s.branchId, false), groupOf(s.branchId, entry.service.id, Date.now()), getReportHeading(s.branchId)]);
  const used = setlists.find((l) => l.id === entry.service.setlistId);
  const body: ServiceDetail = {
    branch: s.branch.name,
    admin: s.role === "admin",
    service: entry.service,
    readings: entry.readings,
    ...figures(entry),
    figures: entry.figures,
    partners: group.filter((g) => g.service.id !== entry.service.id).map((g) => ({ service: g.service, readings: g.readings, ...figures(g), figures: g.figures })),
    reportHeading,
    reportTimeZone: reportTimeZone(),
    setlist: used ? { id: used.id, name: used.name, items: used.items.map((i) => ({ kind: i.kind, title: i.title })) } : null,
    setlists: setlists.map((l) => ({ id: l.id, name: l.name, active: l.active })),
    telegramChat: telegram.chat,
  };
  return NextResponse.json(body);
}

const TYPED = ["watchHours", "newSubscribers", "viewsTyped", "likesTyped", "preacher", "downtime"] as const;
const COUNTS = ["newSubscribers", "viewsTyped", "likesTyped"] as const;
const TEXT_LIMIT = 120;
const MAX_HOURS = 1_000_000;
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

/** Hours with at most one decimal place, as a JSON number (a string, even "654.2", is refused). */
const isHours = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= MAX_HOURS && Math.round(v * 10) / 10 === v;

/** Checks every typed field in the body before any is saved: the fields, or the sentence for the first one that is wrong. */
function typedFields(body: Record<string, unknown>): TypedFields | string {
  const fields: TypedFields = {};
  if (body.watchHours !== undefined) {
    if (body.watchHours !== null && !isHours(body.watchHours)) return "Watch time is hours, like 654.2";
    fields.watchHours = body.watchHours;
  }
  for (const k of COUNTS) {
    const v = body[k];
    if (v === undefined) continue;
    if (v !== null && !(typeof v === "number" && Number.isSafeInteger(v) && v >= 0)) return "Enter a whole number";
    fields[k] = v;
  }
  for (const k of ["preacher", "downtime"] as const) {
    const v = body[k];
    if (v === undefined) continue;
    if (v !== null && typeof v !== "string") return `Keep it under ${TEXT_LIMIT} characters`;
    const t = v === null ? "" : v.trim();
    if (t.length > TEXT_LIMIT) return `Keep it under ${TEXT_LIMIT} characters`;
    fields[k] = t === "" ? null : t;
  }
  return fields;
}

/**
 * PATCH /api/attendance/:id — { setlistId } — which service order the service
 * used, or null for none; or any of the typed fields (watchHours,
 * newSubscribers, viewsTyped, likesTyped, preacher, downtime; null clears
 * one). One kind per request: a body with both is refused. Church PIN, like
 * the service orders themselves.
 */
export async function PATCH(req: Request, { params }: Context) {
  const s = await gate();
  if (s instanceof NextResponse) return s;
  const id = await serviceId(params);
  if (id === null) return NextResponse.json({ error: GONE }, { status: 404 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const typed = body !== null && typeof body === "object" && !Array.isArray(body) && TYPED.some((k) => k in body);
  if (typed) {
    if ("setlistId" in body) return bad("Change the service order and the figures one at a time");
    const fields = typedFields(body);
    if (typeof fields === "string") return bad(fields);
    const saved = await saveTyped(s.branchId, id, fields);
    if (saved === "gone") return NextResponse.json({ error: GONE }, { status: 404 });
    if (saved === "not-youtube") return bad("Only a YouTube service has these figures");
    return NextResponse.json({ ok: true, service: saved.service, figures: saved.figures });
  }

  const setlistId = body?.setlistId;
  if (setlistId !== null && !(typeof setlistId === "number" && Number.isInteger(setlistId) && setlistId > 0)) {
    return NextResponse.json({ error: "Choose a service order, or none" }, { status: 400 });
  }

  const result = await linkSetlist(s.branchId, id, setlistId);
  if (result === "gone") return NextResponse.json({ error: GONE }, { status: 404 });
  if (result === "no-setlist") return NextResponse.json({ error: "That service order is gone — reload the page" }, { status: 400 });
  return NextResponse.json({ ok: true, service: result });
}

/** DELETE /api/attendance/:id — admin. For a sound check or a test that went out on air; the readings go with it. */
export async function DELETE(_req: Request, { params }: Context) {
  const s = await gate(DENIED);
  if (s instanceof NextResponse) return s;
  const id = await serviceId(params);
  if (id === null || !(await deleteService(s.branchId, id))) return NextResponse.json({ error: GONE }, { status: 404 });
  return NextResponse.json({ ok: true });
}
