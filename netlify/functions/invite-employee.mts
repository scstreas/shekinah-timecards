import { createClient } from "@supabase/supabase-js";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const escapeHtml = (value: string) =>
  value.replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

async function removeInvitedUser(
  admin: ReturnType<typeof createClient>,
  userId: string,
  removeProfile: boolean,
) {
  if (removeProfile) {
    const { error } = await admin.from("profiles").delete().eq("id", userId);
    if (error) console.error("Could not roll back employee profile:", error.message);
  }
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) console.error("Could not roll back invited Auth user:", error.message);
}

async function getMicrosoftGraphToken(tenantId: string, clientId: string, clientSecret: string) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
  });

  const response = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  const result = await response.json().catch(() => ({})) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !result.access_token) {
    console.error("Microsoft identity token request failed:", response.status, result.error || "unknown_error");
    throw new Error("Microsoft 365 authentication failed. Check the server-side Microsoft email settings.");
  }

  return result.access_token;
}

async function sendInvitationEmail(
  accessToken: string,
  senderEmail: string,
  recipientEmail: string,
  firstName: string,
  actionLink: string,
) {
  const safeName = escapeHtml(firstName);
  const safeLink = escapeHtml(actionLink);
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:32px 16px;background:#f5f7f8;font-family:Arial,Helvetica,sans-serif;color:#24343a;">
    <div style="max-width:560px;margin:0 auto;padding:32px;background:#ffffff;border:1px solid #e1e7e9;border-radius:12px;">
      <h2 style="margin:0 0 20px;color:#10313a;">Welcome to Shekinah Employee Timecards</h2>
      <p>Hello ${safeName},</p>
      <p>An administrator has created an employee account for you at Shekinah Christian School.</p>
      <p>Use the secure button below to verify your email address and choose your own password.</p>
      <p style="margin:28px 0;"><a href="${safeLink}" style="display:inline-block;padding:12px 20px;background:#10313a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Activate my account</a></p>
      <p style="font-size:13px;color:#59686d;">If the button does not work, copy and paste this address into your browser:<br><a href="${safeLink}" style="overflow-wrap:anywhere;color:#176b82;">${safeLink}</a></p>
      <p style="font-size:13px;color:#59686d;">If you were not expecting this invitation, please contact the school office. Do not forward this email or the activation link.</p>
      <p style="margin-bottom:0;">Shekinah Christian School<br>Employee Timecards</p>
    </div>
  </body>
</html>`;

  const response = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(senderEmail)}/sendMail`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        subject: "You're invited to Shekinah Employee Timecards",
        body: { contentType: "HTML", content: html },
        toRecipients: [{ emailAddress: { address: recipientEmail } }],
      },
      saveToSentItems: true,
    }),
  });

  if (!response.ok) {
    const details = await response.json().catch(() => ({})) as { error?: { code?: string } };
    console.error("Microsoft Graph sendMail failed:", response.status, details.error?.code || "unknown_error");
    throw new Error("Microsoft 365 could not accept the invitation email. Check the Exchange application permission and mailbox scope.");
  }
}

export default async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const supabaseUrl = Netlify.env.get("VITE_SUPABASE_URL");
  const supabaseKey = Netlify.env.get("SUPABASE_SECRET_KEY") || Netlify.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const tenantId = Netlify.env.get("MS_TENANT_ID");
  const clientId = Netlify.env.get("MS_CLIENT_ID");
  const clientSecret = Netlify.env.get("MS_CLIENT_SECRET");
  const senderEmail = Netlify.env.get("MS_SENDER_EMAIL") || "noreply@shekinahchristian.org";

  if (!supabaseUrl || !supabaseKey) {
    console.error("Missing Supabase server credentials for invite-employee.");
    return json({ error: "Employee invitations are not configured on the server yet." }, 503);
  }
  if (!tenantId || !clientId || !clientSecret) {
    console.error("Missing Microsoft 365 server credentials for invite-employee.");
    return json({ error: "Microsoft 365 invitation email is not configured on the server yet." }, 503);
  }

  const authorization = req.headers.get("authorization") || "";
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return json({ error: "Please sign in again before creating an employee." }, 401);

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return json({ error: "The request body must be valid JSON." }, 400);
  }

  const firstName = typeof input.first_name === "string" ? input.first_name.trim() : "";
  const lastName = typeof input.last_name === "string" ? input.last_name.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const employeeNumber = typeof input.employee_number === "string" && input.employee_number.trim() ? input.employee_number.trim() : null;
  const annualSalary = Number(input.annual_salary);
  const fte = Number(input.fte);

  if (!firstName || !lastName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "Enter a valid employee first name, last name, and email address." }, 400);
  }
  if (!Number.isFinite(annualSalary) || annualSalary < 0 || !Number.isFinite(fte) || fte <= 0 || fte > 1) {
    return json({ error: "Enter a valid annual salary and an FTE greater than 0 and no more than 1." }, 400);
  }

  const admin = createClient(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  // Validate the caller's JWT and confirm administrator status from the database.
  const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !authData.user) return json({ error: "Your sign-in session is invalid or expired. Please sign in again." }, 401);

  const { data: callerProfile, error: profileError } = await admin
    .from("profiles")
    .select("role,active")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError) {
    console.error("Could not verify administrator profile:", profileError.message);
    return json({ error: "Unable to verify administrator permissions." }, 500);
  }
  if (callerProfile?.role !== "admin" || callerProfile.active !== true) {
    return json({ error: "Only an active Shekinah administrator can create employee accounts." }, 403);
  }

  let graphToken: string;
  try {
    graphToken = await getMicrosoftGraphToken(tenantId, clientId, clientSecret);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Microsoft 365 authentication failed." }, 502);
  }

  const siteUrl = "https://shekinah-timecards.netlify.app";
  const redirectTo = `${siteUrl}/auth/activate`;
  const { data: inviteData, error: inviteError } = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: {
      data: { first_name: firstName, last_name: lastName, employee_number: employeeNumber },
      redirectTo,
    },
  });

  const invitedUserId = inviteData.user?.id;
  const actionLink = inviteData.properties?.action_link;
  if (inviteError || !invitedUserId || !actionLink) {
    if (invitedUserId) await removeInvitedUser(admin, invitedUserId, false);
    const message = inviteError?.message || "Supabase did not return a usable invitation link.";
    const duplicate = /already|exists|registered|duplicate/i.test(message);
    return json({ error: duplicate ? "An account already exists for this email address. Check Supabase Auth users before proceeding." : "Supabase could not create the employee invitation. Check the Supabase Auth configuration." }, duplicate ? 409 : 502);
  }

  const { error: insertError } = await admin.from("profiles").insert({
    id: invitedUserId,
    first_name: firstName,
    last_name: lastName,
    email,
    role: "employee",
    employee_number: employeeNumber,
    annual_salary: annualSalary,
    fte,
    active: true,
  });

  if (insertError) {
    await removeInvitedUser(admin, invitedUserId, false);
    console.error("Could not create employee profile:", insertError.message);
    if (insertError.code === "23505") return json({ error: "That employee number or email is already assigned to another profile." }, 409);
    return json({ error: "The invitation was created, but the employee profile could not be saved. Contact the system administrator before retrying." }, 500);
  }

  try {
    await sendInvitationEmail(graphToken, senderEmail, email, firstName, actionLink);
  } catch (error) {
    await removeInvitedUser(admin, invitedUserId, true);
    return json({ error: error instanceof Error ? error.message : "Microsoft 365 could not send the invitation email." }, 502);
  }

  return json({ ok: true, employee_id: invitedUserId, email, invitation_sent: true }, 201);
};
