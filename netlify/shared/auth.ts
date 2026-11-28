// Shared by the Netlify Server API (netlify/server) and the employee-admin function (netlify/functions).
import { and, eq, like, sql } from "drizzle-orm";
import { db } from "../../db/index.ts";
import { employees } from "../../db/schema.ts";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export type AuthUser = { id: string; email: string; name: string | null; isAdmin: boolean };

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

/** Validates the caller's Netlify Identity session (cookie or bearer token). */
export async function authenticate(req: Request, fresh = false): Promise<AuthUser> {
  const header = req.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : readCookie(req, "nf_jwt");
  if (!token) throw new HttpError(401, "Please sign in.");

  const cached = authCache.get(token);
  if (!fresh && cached && cached.expires > Date.now()) return cached.user;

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

export function requireAdmin(user: AuthUser) {
  if (!user.isAdmin) throw new HttpError(403, "Administrator access is required.");
}

const knownIds = new Set<string>();

/**
 * Makes sure the signed-in person has an employee record, and keeps their email and name current.
 * If an administrator added them before inviting them (a "pending:" record with the same email),
 * that record is linked to their account. Inactive staff are turned away unless they're administrators.
 */
export async function upsertEmployee(user: AuthUser) {
  if (!knownIds.has(user.id)) {
    const [existing] = await db.select({ id: employees.id }).from(employees).where(eq(employees.id, user.id));
    if (!existing) {
      await db
        .update(employees)
        .set({ id: user.id })
        .where(and(like(employees.id, "pending:%"), sql`lower(${employees.email}) = lower(${user.email})`));
    }
  }
  const [row] = await db
    .insert(employees)
    // Administrators are assumed exempt (no timecards) until someone marks them otherwise.
    .values({ id: user.id, email: user.email, fullName: user.name, nonExempt: !user.isAdmin })
    .onConflictDoUpdate({
      target: employees.id,
      set: {
        email: user.email,
        fullName: sql`coalesce(${user.name}::text, ${employees.fullName})`,
        lastSeenAt: new Date(),
      },
    })
    .returning({ active: employees.active });
  knownIds.add(user.id);
  if (knownIds.size > 2000) knownIds.clear();
  if (!row.active && !user.isAdmin) {
    throw new HttpError(403, "Your timecard account is inactive. Please contact the school office.");
  }
}

export async function readBody(req: Request): Promise<Record<string, any>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

export function handleError(error: unknown) {
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  console.error(error);
  return json({ error: "Something went wrong. Please try again." }, 500);
}
