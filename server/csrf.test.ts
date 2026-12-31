import { describe, expect, it } from "vitest";
import { createCsrfToken, verifyCsrfToken } from "./_core/csrf";

describe("signed CSRF tokens", () => {
  it("accepts an authentic, unexpired token for its signing secret", () => {
    const now = 1_800_000_000_000;
    const token = createCsrfToken("test-only-secret", now);
    expect(verifyCsrfToken(token, "test-only-secret", now + 1_000)).toBe(true);
  });

  it("rejects modified tokens and tokens signed by a different secret", () => {
    const now = 1_800_000_000_000;
    const token = createCsrfToken("test-only-secret", now);
    const signatureStart = token.lastIndexOf(".") + 1;
    const firstSignatureCharacter = token[signatureStart];
    const altered = `${token.slice(0, signatureStart)}${firstSignatureCharacter === "A" ? "B" : "A"}${token.slice(signatureStart + 1)}`;
    expect(verifyCsrfToken(altered, "test-only-secret", now + 1_000)).toBe(false);
    expect(verifyCsrfToken(token, "different-secret", now + 1_000)).toBe(false);
  });

  it("rejects tokens after the 30-minute lifetime or before issuance", () => {
    const now = 1_800_000_000_000;
    const token = createCsrfToken("test-only-secret", now);
    expect(verifyCsrfToken(token, "test-only-secret", now + 30 * 60 * 1000 + 1)).toBe(false);
    expect(verifyCsrfToken(token, "test-only-secret", now - 60 * 1000 - 1)).toBe(false);
  });
});
