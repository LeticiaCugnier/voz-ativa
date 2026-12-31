import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { ENV } from "../_core/env";

const SCRYPT_N = 1 << 15;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024;

function deriveKey(password: string, salt: Buffer, n = SCRYPT_N) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      KEY_LENGTH,
      { N: n, r: SCRYPT_R, p: SCRYPT_P, maxmem: MAX_MEMORY },
      (error, derived) => {
        if (error) reject(error);
        else resolve(derived as Buffer);
      }
    );
  });
}

export function normalizeEmail(email: string) {
  return email.normalize("NFKC").trim().toLowerCase();
}

export function meetsPasswordPolicy(password: string) {
  return (
    password.length >= 12 &&
    password.length <= 128 &&
    /\p{L}/u.test(password) &&
    /\p{N}/u.test(password) &&
    /[^\p{L}\p{N}\s]/u.test(password)
  );
}

export async function hashPassword(password: string) {
  if (!meetsPasswordPolicy(password)) {
    throw new Error("Password does not meet the required policy");
  }
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return [
    "scrypt",
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}

export async function verifyPassword(password: string, encoded: string) {
  const [algorithm, nText, rText, pText, saltText, keyText, extra] =
    encoded.split("$");
  if (
    algorithm !== "scrypt" ||
    nText !== String(SCRYPT_N) ||
    rText !== String(SCRYPT_R) ||
    pText !== String(SCRYPT_P) ||
    !saltText ||
    !keyText ||
    extra !== undefined
  ) {
    return false;
  }

  try {
    const salt = Buffer.from(saltText, "base64url");
    const expected = Buffer.from(keyText, "base64url");
    if (salt.length !== 16 || expected.length !== KEY_LENGTH) return false;
    const actual = await deriveKey(password, salt);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function hashRateLimitKey(scope: "email" | "ip", value: string) {
  const secret = ENV.csrfSecret;
  if (!secret) throw new Error("VOZATIVA_CSRF_SECRET is not configured");
  return createHmac("sha256", secret).update(`${scope}:${value}`).digest("hex");
}

export const DUMMY_PASSWORD_HASH = hashPassword(
  `${randomBytes(32).toString("base64url")}#A1`
);
