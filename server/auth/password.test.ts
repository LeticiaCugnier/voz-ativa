import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hashPassword,
  hashRateLimitKey,
  meetsPasswordPolicy,
  normalizeEmail,
  verifyPassword,
} from "./password";

afterEach(() => vi.unstubAllEnvs());

describe("local password policy and hashing", () => {
  it("requires at least 12 characters with letters, numbers and a symbol", () => {
    expect(meetsPasswordPolicy("Cidadania#2026!")).toBe(true);
    expect(meetsPasswordPolicy("Curta#1")).toBe(false);
    expect(meetsPasswordPolicy("somenteletras123")).toBe(false);
    expect(meetsPasswordPolicy("1234567890123#")).toBe(false);
    expect(meetsPasswordPolicy("Cidadania#2026!".repeat(10))).toBe(false);
  });

  it("stores salted scrypt hashes and verifies without exposing the password", async () => {
    const password = "Cidadania#2026!";
    const first = await hashPassword(password);
    const second = await hashPassword(password);

    expect(first).toMatch(/^scrypt\$32768\$8\$1\$/);
    expect(first).not.toBe(second);
    expect(first).not.toContain(password);
    await expect(verifyPassword(password, first)).resolves.toBe(true);
    await expect(verifyPassword("OutraSenha#2026", first)).resolves.toBe(false);
    await expect(verifyPassword(password, "bad$hash")).resolves.toBe(false);
  });

  it("normalizes addresses and HMACs rate-limit identifiers", () => {
    vi.stubEnv("VOZATIVA_CSRF_SECRET", "unit-test-secret-not-for-deployment");
    expect(normalizeEmail("  Jornal@Exemplo.COM  ")).toBe("jornal@exemplo.com");
    const first = hashRateLimitKey("email", "jornal@exemplo.com");
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(hashRateLimitKey("email", "jornal@exemplo.com")).toBe(first);
    expect(hashRateLimitKey("ip", "jornal@exemplo.com")).not.toBe(first);
  });
});
