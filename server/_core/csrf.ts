import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const CSRF_HEADER_NAME = "x-csrf-token";
const TOKEN_VERSION = "v1";
const TOKEN_TTL_MS = 30 * 60 * 1000;
const CLOCK_SKEW_MS = 60 * 1000;

function signatureFor(payload: string, secret: string) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createCsrfToken(secret: string, now = Date.now()) {
  if (!secret) throw new Error("CSRF signing secret is not configured");
  const payload = `${TOKEN_VERSION}.${now}.${randomBytes(24).toString("base64url")}`;
  return `${payload}.${signatureFor(payload, secret)}`;
}

export function verifyCsrfToken(token: string | undefined, secret: string, now = Date.now()) {
  if (!token || !secret || token.length > 256) return false;
  const [version, issuedAtText, nonce, providedSignature, ...extra] = token.split(".");
  if (version !== TOKEN_VERSION || !issuedAtText || !nonce || !providedSignature || extra.length > 0) return false;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(nonce)) return false;

  const issuedAt = Number(issuedAtText);
  if (!Number.isSafeInteger(issuedAt) || issuedAt > now + CLOCK_SKEW_MS || now - issuedAt > TOKEN_TTL_MS) {
    return false;
  }

  const payload = `${version}.${issuedAtText}.${nonce}`;
  const expected = Buffer.from(signatureFor(payload, secret), "base64url");
  const provided = Buffer.from(providedSignature, "base64url");
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}
