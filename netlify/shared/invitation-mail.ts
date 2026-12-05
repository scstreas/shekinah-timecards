import { INVITATION_SENDER } from "../../src/lib/invitation.js";
import { HttpError } from "./auth.ts";

const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function mailConfig() {
  const tenantId = process.env.M365_TENANT_ID;
  const clientId = process.env.M365_CLIENT_ID;
  const clientSecret = process.env.M365_CLIENT_SECRET;
  if (!tenantId || !clientId || !clientSecret || !UUID_PATTERN.test(tenantId) || !UUID_PATTERN.test(clientId)) return null;
  return { tenantId, clientId, clientSecret };
}

export const invitationMailConfigured = () => Boolean(mailConfig());

export async function sendInvitationMail(email: string, subject: string, message: string) {
  const config = mailConfig();
  if (!config) throw new HttpError(503, "Microsoft 365 invitation delivery is not configured for this site.");

  const auth = await fetch(`https://login.microsoftonline.com/${config.tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "client_credentials",
      scope: "https://graph.microsoft.com/.default",
    }),
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  const token = auth?.ok ? (await auth.json().catch(() => null))?.access_token : null;
  if (typeof token !== "string" || !token) {
    throw new HttpError(502, "Microsoft 365 couldn’t authorize invitation delivery. Ask your email administrator to check the connection.");
  }

  const delivery = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(INVITATION_SENDER)}/sendMail`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        subject,
        body: { contentType: "Text", content: message },
        toRecipients: [{ emailAddress: { address: email } }],
      },
      saveToSentItems: true,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (delivery?.status !== 202) {
    throw new HttpError(502, "Microsoft 365 didn’t accept the invitation. Try again or ask your email administrator to check the sender’s permissions.");
  }
}
