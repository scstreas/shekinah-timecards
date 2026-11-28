// Employee management for administrators: add staff, edit their pay setup, name and email,
// and email them invitations.
//
// This runs as a Netlify Function (not on the Netlify Server with the rest of the API) because
// inviting users and changing their email address needs the Identity operator token, which the
// platform provides to Functions.
import { admin } from "@netlify/identity";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "../../db/index.ts";
import { employees, timeEntries, timecards, weeklyTimecards } from "../../db/schema.ts";
import { HttpError, authenticate, handleError, json, readBody, requireAdmin, upsertEmployee } from "../shared/auth.ts";

type Employee = typeof employees.$inferSelect;
type IdentityUser = Awaited<ReturnType<typeof admin.getUser>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isPending = (id: string) => id.startsWith("pending:");

function identityContext() {
  const ctx = (globalThis as any).netlifyIdentityContext as { url?: string; token?: string } | null;
  if (!ctx?.url || !ctx?.token) {
    throw new HttpError(503, "Invitations and email changes only work on the deployed site, not in local development.");
  }
  return { url: ctx.url, token: ctx.token };
}

/** Sends (or re-sends) a Netlify Identity invitation email. Returns the Identity user. */
async function sendInvite(email: string, fullName: string | null) {
  const { url, token } = identityContext();
  const res = await fetch(`${url}/invite`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, data: fullName ? { full_name: fullName } : {} }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message = String(body.msg ?? body.error_description ?? "");
    if (res.status === 422 && /already/i.test(message)) {
      throw new HttpError(409, `${email} has already accepted an invitation, so there's nothing to resend.`);
    }
    throw new HttpError(502, `The invitation couldn't be sent${message ? `: ${message}` : "."}`);
  }
  return (await res.json()) as { id: string; email: string };
}

async function listIdentityUsers(): Promise<IdentityUser[] | null> {
  try {
    const all: IdentityUser[] = [];
    for (let page = 1; page <= 20; page++) {
      const batch = await admin.listUsers({ page, perPage: 100 });
      all.push(...batch);
      if (batch.length < 100) break;
    }
    return all;
  } catch (error) {
    console.error("Couldn't list Identity users", error);
    return null;
  }
}

function cleanName(value: unknown) {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 120) : "";
  return name || null;
}

function cleanEmail(value: unknown) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!EMAIL_PATTERN.test(email) || email.length > 254) throw new HttpError(400, "Enter a valid email address.");
  return email;
}

function cleanSalary(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const salary = Number(value);
  if (!Number.isFinite(salary) || salary < 0 || salary > 10_000_000) throw new HttpError(400, "Enter a valid annual salary.");
  return Math.round(salary * 100) / 100;
}

function cleanFte(value: unknown) {
  const fte = Number(value);
  if (!Number.isFinite(fte) || fte <= 0 || fte > 1.5) throw new HttpError(400, "FTE must be between 1% and 150% (100% = full time).");
  return Math.round(fte * 10000) / 10000;
}

async function findEmployee(id: string) {
  const [person] = await db.select().from(employees).where(eq(employees.id, id));
  if (!person) throw new HttpError(404, "That employee wasn't found.");
  return person;
}

async function assertEmailFree(email: string, exceptId?: string) {
  const rows = await db
    .select({ id: employees.id })
    .from(employees)
    .where(sql`lower(${employees.email}) = ${email}`);
  if (rows.some((r) => r.id !== exceptId)) throw new HttpError(409, `Another employee already uses ${email}.`);
}

/**
 * Moves an employee record (and its hours and approvals) to a new Identity user ID. Used when a
 * pending employee is invited, or when someone whose sign-in account was deleted is invited again.
 */
async function rekeyEmployee(person: Employee, identityId: string) {
  if (person.id === identityId) return;
  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(employees).where(eq(employees.id, identityId));
    if (existing) {
      await tx
        .update(employees)
        .set({
          fullName: existing.fullName ?? person.fullName,
          annualSalary: person.annualSalary ?? existing.annualSalary,
          fte: person.fte,
          active: person.active,
          nonExempt: person.nonExempt,
        })
        .where(eq(employees.id, identityId));
    } else {
      await tx.insert(employees).values({ ...person, id: identityId });
    }
    await tx.update(timeEntries).set({ employeeId: identityId }).where(eq(timeEntries.employeeId, person.id));
    await tx.update(weeklyTimecards).set({ employeeId: identityId }).where(eq(weeklyTimecards.employeeId, person.id));
    await tx.update(timecards).set({ employeeId: identityId }).where(eq(timecards.employeeId, person.id));
    await tx.delete(employees).where(eq(employees.id, person.id));
  });
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

async function listEmployees() {
  const identityUsers = await listIdentityUsers();

  // Anyone invited from the Netlify dashboard (or who hasn't signed in yet) gets a record too.
  if (identityUsers?.length) {
    const known = new Set((await db.select({ id: employees.id }).from(employees)).map((r) => r.id));
    const missing = identityUsers.filter((u) => !known.has(u.id) && u.email && (u.invitedAt || u.roles?.includes("admin")));
    if (missing.length) {
      await db
        .insert(employees)
        .values(missing.map((u) => ({
          id: u.id,
          email: u.email!,
          fullName: (u.userMetadata?.full_name as string) || null,
          nonExempt: !u.roles?.includes("admin"),
        })))
        .onConflictDoNothing();
    }
  }

  const [rows, hours] = await Promise.all([
    db.select().from(employees).orderBy(asc(employees.fullName), asc(employees.email)),
    db
      .select({ employeeId: timeEntries.employeeId, count: sql<number>`count(*)::int` })
      .from(timeEntries)
      .groupBy(timeEntries.employeeId),
  ]);
  const byId = new Map((identityUsers ?? []).map((u) => [u.id, u]));
  const entryCounts = new Map(hours.map((h) => [h.employeeId, Number(h.count)]));

  return json({
    identityAvailable: identityUsers !== null,
    employees: rows.map((person) => {
      const account = byId.get(person.id);
      let status: string;
      if (isPending(person.id)) status = "not_invited";
      else if (!identityUsers) status = "unknown";
      else if (!account) status = "no_account";
      else if (account.confirmedAt || account.lastSignInAt) status = "active";
      else status = "invited";
      return {
        id: person.id,
        email: person.email,
        fullName: person.fullName,
        annualSalary: person.annualSalary,
        fte: person.fte,
        active: person.active,
        nonExempt: person.nonExempt,
        isAdmin: Boolean(account?.roles?.includes("admin")),
        status,
        invitedAt: account?.invitedAt ?? null,
        lastSignInAt: account?.lastSignInAt ?? null,
        hasEntries: (entryCounts.get(person.id) ?? 0) > 0,
      };
    }),
  });
}

async function createEmployee(req: Request) {
  const body = await readBody(req);
  const email = cleanEmail(body.email);
  const fullName = cleanName(body.fullName);
  if (!fullName) throw new HttpError(400, "Enter the employee's name.");
  await assertEmailFree(email);

  const [person] = await db
    .insert(employees)
    .values({
      id: `pending:${crypto.randomUUID()}`,
      email,
      fullName,
      annualSalary: cleanSalary(body.annualSalary),
      fte: body.fte !== undefined ? cleanFte(body.fte) : 1,
      nonExempt: body.nonExempt !== undefined ? Boolean(body.nonExempt) : true,
    })
    .returning();

  if (!body.sendInvite) return json({ ok: true, invited: false }, 201);
  try {
    const invited = await sendInvite(email, fullName);
    await rekeyEmployee(person, String(invited.id));
    return json({ ok: true, invited: true }, 201);
  } catch (error) {
    const message = error instanceof HttpError ? error.message : "The invitation couldn't be sent.";
    if (!(error instanceof HttpError)) console.error(error);
    return json({ ok: true, invited: false, inviteError: `${fullName} was added, but ${message.charAt(0).toLowerCase()}${message.slice(1)}` }, 201);
  }
}

async function updateEmployee(req: Request, id: string, actingUserId: string) {
  const person = await findEmployee(id);
  const body = await readBody(req);
  const set: Partial<Employee> = {};

  if (body.fullName !== undefined) {
    const name = cleanName(body.fullName);
    if (!name) throw new HttpError(400, "Enter the employee's name.");
    set.fullName = name;
  }
  if (body.annualSalary !== undefined) set.annualSalary = cleanSalary(body.annualSalary);
  if (body.fte !== undefined) set.fte = cleanFte(body.fte);
  if (body.nonExempt !== undefined) set.nonExempt = Boolean(body.nonExempt);
  if (body.active !== undefined) {
    if (!body.active && id === actingUserId) throw new HttpError(400, "You can't make your own account inactive.");
    set.active = Boolean(body.active);
  }

  let emailChanged = false;
  if (body.email !== undefined) {
    const email = cleanEmail(body.email);
    if (email !== person.email.toLowerCase()) {
      await assertEmailFree(email, id);
      set.email = email;
      emailChanged = true;
    }
  }

  // Keep the sign-in account in step with the employee record.
  let account: IdentityUser | null = null;
  if (!isPending(id) && (emailChanged || set.fullName)) {
    identityContext();
    try {
      account = await admin.getUser(id);
    } catch (error: any) {
      // A deleted sign-in account just means there's nothing to update there.
      if (error?.status !== 404) throw new HttpError(502, "The sign-in account couldn't be checked. Please try again.");
    }
    if (account) {
      try {
        await admin.updateUser(id, {
          ...(emailChanged ? { email: set.email } : {}),
          ...(set.fullName ? { user_metadata: { ...(account.userMetadata ?? {}), full_name: set.fullName } } : {}),
        });
      } catch (error: any) {
        throw new HttpError(502, `The sign-in account couldn't be updated${error?.message ? `: ${error.message}` : "."}`);
      }
    }
  }

  if (Object.keys(set).length) await db.update(employees).set(set).where(eq(employees.id, id));

  // An invitation that hasn't been accepted yet went to the old address, so send a new one.
  let reinvited = false;
  if (emailChanged && account && !account.confirmedAt && account.invitedAt) {
    await sendInvite(set.email!, set.fullName ?? person.fullName).then(() => { reinvited = true; }).catch(() => null);
  }
  return json({ ok: true, reinvited });
}

async function inviteEmployee(id: string) {
  const person = await findEmployee(id);
  if (!person.active) throw new HttpError(409, "Make this employee active before inviting them.");
  const invited = await sendInvite(person.email, person.fullName);
  await rekeyEmployee(person, String(invited.id));
  return json({ ok: true });
}

async function deleteEmployee(id: string) {
  const person = await findEmployee(id);
  if (!isPending(person.id)) {
    throw new HttpError(409, "Only employees who haven't been invited yet can be deleted. Make them inactive instead.");
  }
  await db.delete(employees).where(eq(employees.id, id));
  return json({ ok: true });
}

export default async (req: Request) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = req.method;

  try {
    const user = await authenticate(req);
    requireAdmin(user);
    await upsertEmployee(user);

    if (path === "/admin-api/employees" && method === "GET") return await listEmployees();
    if (path === "/admin-api/employees" && method === "POST") return await createEmployee(req);

    const inviteMatch = /^\/admin-api\/employees\/([^/]+)\/invite$/.exec(path);
    if (inviteMatch && method === "POST") return await inviteEmployee(decodeURIComponent(inviteMatch[1]));

    const match = /^\/admin-api\/employees\/([^/]+)$/.exec(path);
    if (match && method === "PATCH") return await updateEmployee(req, decodeURIComponent(match[1]), user.id);
    if (match && method === "DELETE") return await deleteEmployee(decodeURIComponent(match[1]));

    return json({ error: "Not found" }, 404);
  } catch (error) {
    return handleError(error);
  }
};

export const config = {
  path: ["/admin-api/employees", "/admin-api/employees/*"],
};
