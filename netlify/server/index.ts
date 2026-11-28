import type { Config, Context } from "@netlify/server";
import { and, asc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { db } from "../../db/index.ts";
import { employees, timecards, timeEntries } from "../../db/schema.ts";
import {
  entryMinutes,
  isPeriodStart,
  isValidTimeZone,
  localDate,
  periodEnd,
  periodStartFor,
} from "../../src/lib/periods.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

const MAX_SHIFT_MINUTES = 24 * 60;
const MAX_NOTE_LENGTH = 500;
const LOCKED_STATUSES = ["submitted", "approved"];

type AuthUser = { id: string; email: string; name: string | null; isAdmin: boolean };

type Entry = typeof timeEntries.$inferSelect;

function readCookie(req: Request, name: string) {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

// Short-lived cache so each request doesn't round-trip to Identity.
const authCache = new Map<string, { user: AuthUser; expires: number }>();

async function authenticate(req: Request, fresh = false): Promise<AuthUser> {
  const header = req.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : readCookie(req, "nf_jwt");
  if (!token) throw new HttpError(401, "Please sign in.");

  const cached = authCache.get(token);
  if (!fresh && cached && cached.expires > Date.now()) return cached.user;

  // Validate the token with the site's Netlify Identity instance.
  const origin = new URL(req.url).origin;
  const res = await fetch(`${origin}/.netlify/identity/user`, {
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => null);
  if (!res || !res.ok) throw new HttpError(401, "Your session has expired. Please sign in again.");

  const data = await res.json();
  const roles: string[] = data?.app_metadata?.roles ?? [];
  const user: AuthUser = {
    id: String(data.id),
    email: String(data.email),
    name: data?.user_metadata?.full_name || null,
    isAdmin: roles.includes("admin"),
  };

  // Staff accounts are invite-only. Reject accounts that were created by self sign-up.
  if (!data?.invited_at && !user.isAdmin) {
    throw new HttpError(403, "This account wasn't created from a school invitation. Please contact the school office.");
  }

  if (authCache.size > 500) authCache.clear();
  authCache.set(token, { user, expires: Date.now() + 60_000 });
  return user;
}

async function upsertEmployee(user: AuthUser) {
  await db
    .insert(employees)
    .values({ id: user.id, email: user.email, fullName: user.name })
    .onConflictDoUpdate({
      target: employees.id,
      set: { email: user.email, fullName: user.name, lastSeenAt: new Date() },
    });
}

function requireAdmin(user: AuthUser) {
  if (!user.isAdmin) throw new HttpError(403, "Administrator access is required.");
}

function timeZoneOf(req: Request) {
  const tz = req.headers.get("x-timezone");
  return isValidTimeZone(tz) ? (tz as string) : "UTC";
}

function requirePeriod(value: string | null) {
  if (!value || !isPeriodStart(value)) throw new HttpError(400, "Choose a valid pay period.");
  return value;
}

async function readBody(req: Request): Promise<Record<string, any>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

function parseInstant(value: unknown, label: string) {
  const date = typeof value === "string" ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) throw new HttpError(400, `Enter a valid ${label}.`);
  return date;
}

function cleanNote(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, MAX_NOTE_LENGTH) : "";
}

function cleanBreak(value: unknown) {
  const minutes = Number(value ?? 0);
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 600) {
    throw new HttpError(400, "Break must be between 0 and 600 minutes.");
  }
  return minutes;
}

function validateShift(clockIn: Date, clockOut: Date, breakMinutes: number) {
  const minutes = (clockOut.getTime() - clockIn.getTime()) / 60000;
  if (minutes <= 0) throw new HttpError(400, "End time must be after start time.");
  if (minutes > MAX_SHIFT_MINUTES) throw new HttpError(400, "A single entry can't be longer than 24 hours.");
  if (breakMinutes >= minutes) throw new HttpError(400, "Break can't be as long as the shift.");
  if (clockIn.getTime() > Date.now() + 5 * 60000) throw new HttpError(400, "Entries can't start in the future.");
}

async function getTimecard(employeeId: string, period: string) {
  const [card] = await db
    .select()
    .from(timecards)
    .where(and(eq(timecards.employeeId, employeeId), eq(timecards.periodStart, period)));
  return card ?? null;
}

async function assertPeriodOpen(employeeId: string, workDate: string) {
  const period = periodStartFor(workDate)!;
  const card = await getTimecard(employeeId, period);
  if (card && LOCKED_STATUSES.includes(card.status)) {
    throw new HttpError(
      409,
      card.status === "approved"
        ? "This pay period has been approved and can no longer be changed."
        : "This timecard has been submitted. Withdraw it before making changes.",
    );
  }
}

async function overlaps(employeeId: string, clockIn: Date, clockOut: Date | null, ignoreId?: number) {
  const end = clockOut ?? new Date("9999-12-31T00:00:00Z");
  const rows = await db
    .select({ id: timeEntries.id })
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.employeeId, employeeId),
        sql`${timeEntries.clockIn} < ${end.toISOString()}::timestamptz`,
        sql`coalesce(${timeEntries.clockOut}, now()) > ${clockIn.toISOString()}::timestamptz`,
        ignoreId ? sql`${timeEntries.id} <> ${ignoreId}` : sql`true`,
      ),
    )
    .limit(1);
  return rows.length > 0;
}

async function getOpenEntry(employeeId: string) {
  const [entry] = await db
    .select()
    .from(timeEntries)
    .where(and(eq(timeEntries.employeeId, employeeId), isNull(timeEntries.clockOut)))
    .limit(1);
  return entry ?? null;
}

async function entriesForPeriod(employeeId: string, period: string) {
  return db
    .select()
    .from(timeEntries)
    .where(
      and(
        eq(timeEntries.employeeId, employeeId),
        gte(timeEntries.workDate, period),
        lte(timeEntries.workDate, periodEnd(period)),
      ),
    )
    .orderBy(asc(timeEntries.clockIn));
}

async function findEntry(id: number, user: AuthUser) {
  const [entry] = await db.select().from(timeEntries).where(eq(timeEntries.id, id));
  if (!entry || (entry.employeeId !== user.id && !user.isAdmin)) {
    throw new HttpError(404, "That entry wasn't found.");
  }
  return entry;
}

const totalMinutes = (entries: Entry[]) => entries.reduce((sum, e) => sum + entryMinutes(e), 0);

// ---------------------------------------------------------------------------
// Employee routes
// ---------------------------------------------------------------------------

async function getMe(user: AuthUser) {
  return json({ user, openEntry: await getOpenEntry(user.id) });
}

async function getMyPeriod(user: AuthUser, url: URL) {
  const period = requirePeriod(url.searchParams.get("period"));
  const [entries, timecard] = await Promise.all([entriesForPeriod(user.id, period), getTimecard(user.id, period)]);
  return json({ period, periodEnd: periodEnd(period), entries, timecard });
}

async function clockIn(user: AuthUser, req: Request) {
  if (await getOpenEntry(user.id)) throw new HttpError(409, "You're already clocked in.");
  const now = new Date();
  const workDate = localDate(now, timeZoneOf(req));
  await assertPeriodOpen(user.id, workDate);
  const body = await readBody(req);
  const [entry] = await db
    .insert(timeEntries)
    .values({ employeeId: user.id, workDate, clockIn: now, note: cleanNote(body.note), source: "clock" })
    .returning();
  return json(entry, 201);
}

async function clockOut(user: AuthUser, req: Request) {
  const open = await getOpenEntry(user.id);
  if (!open) throw new HttpError(409, "You're not clocked in.");
  const body = await readBody(req);
  const now = new Date();
  const breakMinutes = cleanBreak(body.breakMinutes ?? open.breakMinutes);
  if ((now.getTime() - open.clockIn.getTime()) / 60000 > MAX_SHIFT_MINUTES) {
    throw new HttpError(409, "This shift is over 24 hours. Edit the entry to set the correct end time.");
  }
  const [entry] = await db
    .update(timeEntries)
    .set({
      clockOut: now,
      breakMinutes: Math.min(breakMinutes, Math.max(0, Math.floor((now.getTime() - open.clockIn.getTime()) / 60000) - 1)),
      note: body.note !== undefined ? cleanNote(body.note) : open.note,
      updatedAt: now,
    })
    .where(eq(timeEntries.id, open.id))
    .returning();
  return json(entry);
}

async function createEntry(user: AuthUser, req: Request) {
  const body = await readBody(req);
  let employeeId = user.id;
  if (body.employeeId && body.employeeId !== user.id) {
    requireAdmin(user);
    const [target] = await db.select().from(employees).where(eq(employees.id, String(body.employeeId)));
    if (!target) throw new HttpError(404, "That staff member wasn't found.");
    employeeId = target.id;
  }
  const start = parseInstant(body.clockIn, "start time");
  const end = parseInstant(body.clockOut, "end time");
  const breakMinutes = cleanBreak(body.breakMinutes);
  validateShift(start, end, breakMinutes);
  const workDate = localDate(start, timeZoneOf(req));
  if (!user.isAdmin) await assertPeriodOpen(employeeId, workDate);
  if (await overlaps(employeeId, start, end)) throw new HttpError(409, "This overlaps another entry.");

  const [entry] = await db
    .insert(timeEntries)
    .values({
      employeeId,
      workDate,
      clockIn: start,
      clockOut: end,
      breakMinutes,
      note: cleanNote(body.note),
      source: "manual",
      editedBy: employeeId !== user.id ? user.email : null,
    })
    .returning();
  return json(entry, 201);
}

async function updateEntry(user: AuthUser, req: Request, id: number) {
  const entry = await findEntry(id, user);
  const body = await readBody(req);
  const start = body.clockIn !== undefined ? parseInstant(body.clockIn, "start time") : entry.clockIn;
  const end =
    body.clockOut !== undefined
      ? body.clockOut === null
        ? null
        : parseInstant(body.clockOut, "end time")
      : entry.clockOut;
  if (!end && entry.clockOut) throw new HttpError(400, "Enter an end time.");
  const breakMinutes = body.breakMinutes !== undefined ? cleanBreak(body.breakMinutes) : entry.breakMinutes;
  if (end) validateShift(start, end, breakMinutes);
  const workDate = localDate(start, timeZoneOf(req));

  if (!user.isAdmin) {
    await assertPeriodOpen(entry.employeeId, entry.workDate);
    await assertPeriodOpen(entry.employeeId, workDate);
  }
  if (await overlaps(entry.employeeId, start, end, entry.id)) throw new HttpError(409, "This overlaps another entry.");

  const [updated] = await db
    .update(timeEntries)
    .set({
      clockIn: start,
      clockOut: end,
      breakMinutes,
      workDate,
      note: body.note !== undefined ? cleanNote(body.note) : entry.note,
      editedBy: entry.employeeId !== user.id ? user.email : entry.editedBy,
      updatedAt: new Date(),
    })
    .where(eq(timeEntries.id, entry.id))
    .returning();
  return json(updated);
}

async function deleteEntry(user: AuthUser, id: number) {
  const entry = await findEntry(id, user);
  if (!user.isAdmin) await assertPeriodOpen(entry.employeeId, entry.workDate);
  await db.delete(timeEntries).where(eq(timeEntries.id, entry.id));
  return json({ ok: true });
}

async function submitTimecard(user: AuthUser, req: Request) {
  const body = await readBody(req);
  const period = requirePeriod(body.period ?? null);
  const entries = await entriesForPeriod(user.id, period);
  if (entries.length === 0) throw new HttpError(400, "Add at least one entry before submitting.");
  if (entries.some((e) => !e.clockOut)) throw new HttpError(400, "Clock out before submitting this timecard.");

  const existing = await getTimecard(user.id, period);
  if (existing?.status === "approved") throw new HttpError(409, "This timecard is already approved.");
  if (existing?.status === "submitted") throw new HttpError(409, "This timecard is already submitted.");

  const [card] = await db
    .insert(timecards)
    .values({ employeeId: user.id, periodStart: period, status: "submitted" })
    .onConflictDoUpdate({
      target: [timecards.employeeId, timecards.periodStart],
      set: { status: "submitted", submittedAt: new Date(), reviewedAt: null, reviewedBy: null, reviewNote: "" },
    })
    .returning();
  return json(card);
}

async function withdrawTimecard(user: AuthUser, req: Request) {
  const body = await readBody(req);
  const period = requirePeriod(body.period ?? null);
  const card = await getTimecard(user.id, period);
  if (!card || card.status !== "submitted") throw new HttpError(409, "Only a submitted timecard can be withdrawn.");
  await db.delete(timecards).where(eq(timecards.id, card.id));
  return json({ ok: true });
}

// ---------------------------------------------------------------------------
// Administrator routes
// ---------------------------------------------------------------------------

async function adminSummary(url: URL) {
  const period = requirePeriod(url.searchParams.get("period"));
  const [staff, entries, cards] = await Promise.all([
    db.select().from(employees).orderBy(asc(employees.fullName), asc(employees.email)),
    db
      .select()
      .from(timeEntries)
      .where(and(gte(timeEntries.workDate, period), lte(timeEntries.workDate, periodEnd(period)))),
    db.select().from(timecards).where(eq(timecards.periodStart, period)),
  ]);
  const openNow = await db.select({ employeeId: timeEntries.employeeId }).from(timeEntries).where(isNull(timeEntries.clockOut));
  const openSet = new Set(openNow.map((r) => r.employeeId));

  const rows = staff.map((person) => {
    const mine = entries.filter((e) => e.employeeId === person.id);
    const card = cards.find((c) => c.employeeId === person.id) ?? null;
    return {
      employee: person,
      totalMinutes: totalMinutes(mine),
      entryCount: mine.length,
      timecard: card,
      clockedIn: openSet.has(person.id),
    };
  });
  return json({ period, periodEnd: periodEnd(period), rows });
}

async function adminEmployeePeriod(url: URL) {
  const period = requirePeriod(url.searchParams.get("period"));
  const employeeId = url.searchParams.get("employee") ?? "";
  const [person] = await db.select().from(employees).where(eq(employees.id, employeeId));
  if (!person) throw new HttpError(404, "That staff member wasn't found.");
  const [entries, timecard] = await Promise.all([entriesForPeriod(person.id, period), getTimecard(person.id, period)]);
  return json({ employee: person, period, periodEnd: periodEnd(period), entries, timecard });
}

async function adminReview(user: AuthUser, req: Request) {
  const body = await readBody(req);
  const period = requirePeriod(body.period ?? null);
  const employeeId = String(body.employeeId ?? "");
  const action = body.action;
  if (action !== "approve" && action !== "return") throw new HttpError(400, "Choose approve or return.");

  const card = await getTimecard(employeeId, period);
  if (!card) throw new HttpError(409, "This timecard hasn't been submitted yet.");
  if (action === "approve" && card.status !== "submitted") {
    throw new HttpError(409, "Only submitted timecards can be approved.");
  }
  if (action === "return" && card.status === "returned") throw new HttpError(409, "This timecard was already returned.");

  const [updated] = await db
    .update(timecards)
    .set({
      status: action === "approve" ? "approved" : "returned",
      reviewedAt: new Date(),
      reviewedBy: user.email,
      reviewNote: cleanNote(body.note),
    })
    .where(eq(timecards.id, card.id))
    .returning();
  return json(updated);
}

function csvCell(value: unknown) {
  const text = value === null || value === undefined ? "" : String(value);
  // Neutralise spreadsheet formulas and quote everything.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function adminExport(req: Request, url: URL) {
  const period = requirePeriod(url.searchParams.get("period"));
  const tz = isValidTimeZone(url.searchParams.get("tz")) ? url.searchParams.get("tz")! : timeZoneOf(req);
  const [staff, entries, cards] = await Promise.all([
    db.select().from(employees),
    db
      .select()
      .from(timeEntries)
      .where(and(gte(timeEntries.workDate, period), lte(timeEntries.workDate, periodEnd(period))))
      .orderBy(asc(timeEntries.clockIn)),
    db.select().from(timecards).where(eq(timecards.periodStart, period)),
  ]);
  const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  const byId = new Map(staff.map((s) => [s.id, s]));

  const lines = [
    ["Employee", "Email", "Date", "Start", "End", "Break (min)", "Hours", "Note", "Entry type", "Timecard status"],
  ];
  for (const e of entries) {
    const person = byId.get(e.employeeId);
    const card = cards.find((c) => c.employeeId === e.employeeId);
    lines.push([
      person?.fullName ?? "",
      person?.email ?? "",
      e.workDate,
      timeFmt.format(e.clockIn),
      e.clockOut ? timeFmt.format(e.clockOut) : "(still clocked in)",
      String(e.breakMinutes),
      (entryMinutes(e) / 60).toFixed(2),
      e.note,
      e.source === "manual" ? "Manual" : "Clock",
      card?.status ?? "not submitted",
    ]);
  }
  lines.push([]);
  lines.push(["Totals", "Email", "Hours", "Timecard status"]);
  for (const person of staff) {
    const mine = entries.filter((e) => e.employeeId === person.id);
    if (!mine.length) continue;
    const card = cards.find((c) => c.employeeId === person.id);
    lines.push([person.fullName ?? "", person.email, (totalMinutes(mine) / 60).toFixed(2), card?.status ?? "not submitted"]);
  }
  const csv = lines.map((row) => row.map(csvCell).join(",")).join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="timecards-${period}-to-${periodEnd(period)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export default async (req: Request, _context: Context) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = req.method;

  try {
    const user = await authenticate(req, path === "/api/me");
    await upsertEmployee(user);

    if (path === "/api/me" && method === "GET") return await getMe(user);
    if (path === "/api/entries" && method === "GET") return await getMyPeriod(user, url);
    if (path === "/api/entries" && method === "POST") return await createEntry(user, req);
    if (path === "/api/clock/in" && method === "POST") return await clockIn(user, req);
    if (path === "/api/clock/out" && method === "POST") return await clockOut(user, req);
    if (path === "/api/timecards/submit" && method === "POST") return await submitTimecard(user, req);
    if (path === "/api/timecards/withdraw" && method === "POST") return await withdrawTimecard(user, req);

    const entryMatch = /^\/api\/entries\/(\d+)$/.exec(path);
    if (entryMatch) {
      const id = Number(entryMatch[1]);
      if (method === "PATCH") return await updateEntry(user, req, id);
      if (method === "DELETE") return await deleteEntry(user, id);
    }

    if (path.startsWith("/api/admin/")) {
      requireAdmin(user);
      if (path === "/api/admin/summary" && method === "GET") return await adminSummary(url);
      if (path === "/api/admin/employee" && method === "GET") return await adminEmployeePeriod(url);
      if (path === "/api/admin/review" && method === "POST") return await adminReview(user, req);
      if (path === "/api/admin/export" && method === "GET") return await adminExport(req, url);
    }

    return json({ error: "Not found" }, 404);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error(error);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
};

export const config: Config = {
  path: "/api/*",
};
