import { and, eq } from "drizzle-orm";
import { emailAccessRequests, roles } from "../../drizzle/schema";
import { appendAuditLog, getDb } from "../db";
import { ENV } from "../_core/env";

const BREVO_API = "https://api.brevo.com/v3";
export const ACCESS_APPROVED_MESSAGE =
  "Seu acesso à plataforma Voz Ativa foi aprovado! Agora você já pode acessar sua conta utilizando seu e-mail e a senha cadastrada. Seja bem-vindo(a) à nossa equipe!";

const ROLE_LABELS: Record<string, string> = {
  admin: "administrador(a)",
  editor: "editor(a)",
  reporter: "repórter",
};

export function accessApprovedMessage(roleKey?: string | null): string {
  const label = roleKey ? ROLE_LABELS[roleKey] : undefined;
  if (!label) return ACCESS_APPROVED_MESSAGE;
  return `Seu acesso à plataforma Voz Ativa foi liberado! Agora você já pode acessar a plataforma como ${label}, utilizando seu e-mail e a senha cadastrada. Obrigado por fazer parte desse projeto — seja muito bem-vindo(a)!`;
}

export type BrevoReadinessReason =
  | "ready"
  | "missing_configuration"
  | "invalid_public_origin"
  | "sender_not_active"
  | "domain_not_verified"
  | "provider_unavailable";

export interface BrevoReadiness {
  ready: boolean;
  reason: BrevoReadinessReason;
}

type Sender = { email?: unknown; active?: unknown };
type Domain = {
  domain_name?: unknown;
  authenticated?: unknown;
  verified?: unknown;
};

export function isValidPublicOrigin(value: string): boolean {
  try {
    const url = new URL(value.trim());
    const normalized = value.trim().replace(/\/+$/, "");
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === "/" &&
      normalized === url.origin
    );
  } catch {
    return false;
  }
}

export function assessBrevoReadiness(input: {
  origin: string;
  apiKeyPresent: boolean;
  senderEmail: string;
  senders: Sender[];
  domains: Domain[];
}): BrevoReadiness {
  if (!input.apiKeyPresent || !input.senderEmail.trim()) {
    return { ready: false, reason: "missing_configuration" };
  }
  if (!isValidPublicOrigin(input.origin)) {
    return { ready: false, reason: "invalid_public_origin" };
  }
  const senderEmail = input.senderEmail.trim().toLowerCase();
  const [localPart, senderDomain] = senderEmail.split("@");
  if (!localPart || !senderDomain) {
    return { ready: false, reason: "missing_configuration" };
  }
  const senderActive = input.senders.some(
    sender =>
      typeof sender.email === "string" &&
      sender.email.trim().toLowerCase() === senderEmail &&
      sender.active === true
  );
  if (!senderActive) return { ready: false, reason: "sender_not_active" };
  const domainVerified = input.domains.some(
    domain =>
      typeof domain.domain_name === "string" &&
      domain.domain_name.trim().toLowerCase() === senderDomain &&
      domain.verified === true &&
      domain.authenticated === true
  );
  return domainVerified
    ? { ready: true, reason: "ready" }
    : { ready: false, reason: "domain_not_verified" };
}

async function brevoGet(path: string, apiKey: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    return await fetch(`${BREVO_API}${path}`, {
      method: "GET",
      headers: { "api-key": apiKey, accept: "application/json" },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function getBrevoReadiness(): Promise<BrevoReadiness> {
  const apiKey = ENV.brevoApiKey.trim();
  const senderEmail = ENV.brevoSenderEmail;
  const origin = ENV.configuredPublicOrigin;
  if (!apiKey || !senderEmail) {
    return { ready: false, reason: "missing_configuration" };
  }
  if (!isValidPublicOrigin(origin)) {
    return { ready: false, reason: "invalid_public_origin" };
  }

  try {
    // Read-only verification endpoints: no message is sent by this check.
    const [sendersResponse, domainsResponse] = await Promise.all([
      brevoGet("/senders", apiKey),
      brevoGet("/senders/domains", apiKey),
    ]);
    if (!sendersResponse.ok || !domainsResponse.ok) {
      return { ready: false, reason: "provider_unavailable" };
    }
    const [sendersPayload, domainsPayload] = await Promise.all([
      sendersResponse.json() as Promise<{ senders?: Sender[] }>,
      domainsResponse.json() as Promise<{ domains?: Domain[] }>,
    ]);
    return assessBrevoReadiness({
      origin,
      apiKeyPresent: true,
      senderEmail,
      senders: Array.isArray(sendersPayload.senders) ? sendersPayload.senders : [],
      domains: Array.isArray(domainsPayload.domains) ? domainsPayload.domains : [],
    });
  } catch {
    return { ready: false, reason: "provider_unavailable" };
  }
}

/** Generic account mail; must never include passwords or other credentials. */
export async function sendAccountEmail(input: { to: string; subject: string; text: string }) {
  const readiness = await getBrevoReadiness();
  if (!readiness.ready) return false;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(`${BREVO_API}/smtp/email`, {
      method: "POST",
      headers: { "api-key": ENV.brevoApiKey.trim(), accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ sender: { email: ENV.brevoSenderEmail, name: "VOZ ATIVA" }, to: [{ email: input.to }], subject: input.subject, textContent: input.text }),
      signal: controller.signal,
    });
    return response.ok;
  } catch { return false; }
  finally { clearTimeout(timeout); }
}

export type ApprovalNotificationResult =
  | { status: "accepted" }
  | { status: "deferred"; reason: BrevoReadinessReason }
  | { status: "failed"; reason: "request_not_found" | "provider_rejected" };

async function recordNotificationEvent(input: {
  requestId: number;
  actorUserId: number;
  status: "accepted" | "deferred" | "failed";
  reason?: string;
  providerStatus?: number;
}) {
  await appendAuditLog({
    actorUserId: input.actorUserId,
    action: `auth.access_notification_${input.status}`,
    entityType: "email_access_request",
    entityId: String(input.requestId),
    metadata: {
      provider: "brevo",
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.providerStatus ? { providerStatus: input.providerStatus } : {}),
    },
  });
}

/**
 * Sends only after the sender is active and its exact domain is verified and
 * authenticated in Brevo. Brevo's official API references:
 * https://developers.brevo.com/reference/get-senders
 * https://developers.brevo.com/reference/get-domains
 * https://developers.brevo.com/reference/send-transac-email
 */
export async function sendApprovalNotification(input: {
  requestId: number;
  actorUserId: number;
}): Promise<ApprovalNotificationResult> {
  const db = await getDb();
  if (!db) return { status: "failed", reason: "request_not_found" };
  const [request] = await db
    .select({
      email: emailAccessRequests.normalizedEmail,
      status: emailAccessRequests.status,
      roleKey: roles.key,
    })
    .from(emailAccessRequests)
    .leftJoin(roles, eq(emailAccessRequests.grantedRoleId, roles.id))
    .where(
      and(
        eq(emailAccessRequests.id, input.requestId),
        eq(emailAccessRequests.status, "approved")
      )
    )
    .limit(1);
  if (!request?.email) {
    return { status: "failed", reason: "request_not_found" };
  }

  const readiness = await getBrevoReadiness();
  if (!readiness.ready) {
    await recordNotificationEvent({
      ...input,
      status: "deferred",
      reason: readiness.reason,
    }).catch(() => undefined);
    return { status: "deferred", reason: readiness.reason };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  let response: Response;
  try {
    response = await fetch(`${BREVO_API}/smtp/email`, {
      method: "POST",
      headers: {
        "api-key": ENV.brevoApiKey.trim(),
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: { email: ENV.brevoSenderEmail, name: "VOZ ATIVA" },
        to: [{ email: request.email }],
        subject: "Acesso aprovado — VOZ ATIVA",
        textContent: accessApprovedMessage(request.roleKey),
        htmlContent: `<p>${accessApprovedMessage(request.roleKey)}</p>`,
      }),
      signal: controller.signal,
    });
  } catch {
    await recordNotificationEvent({
      ...input,
      status: "failed",
      reason: "provider_rejected",
    }).catch(() => undefined);
    return { status: "failed", reason: "provider_rejected" };
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    await recordNotificationEvent({
      ...input,
      status: "failed",
      reason: "provider_rejected",
      providerStatus: response.status,
    }).catch(() => undefined);
    return { status: "failed", reason: "provider_rejected" };
  }

  await recordNotificationEvent({ ...input, status: "accepted" }).catch(() => undefined);
  return { status: "accepted" };
}
