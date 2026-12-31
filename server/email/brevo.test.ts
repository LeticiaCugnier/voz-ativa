import { describe, expect, it } from "vitest";
import {
  assessBrevoReadiness,
  isValidPublicOrigin,
} from "./brevo";

const validConfiguration = {
  origin: "https://vozativa.example",
  apiKeyPresent: true,
  senderEmail: "redacao@vozativa.example",
  senders: [{ email: "redacao@vozativa.example", active: true }],
  domains: [
    {
      domain_name: "vozativa.example",
      verified: true,
      authenticated: true,
    },
  ],
};

describe("Brevo approval notification gate", () => {
  it("accepts only a bare HTTPS public origin", () => {
    expect(isValidPublicOrigin("https://vozativa.example")).toBe(true);
    expect(isValidPublicOrigin("http://vozativa.example")).toBe(false);
    expect(isValidPublicOrigin("https://vozativa.example/admin")).toBe(false);
    expect(isValidPublicOrigin("https://user:pass@vozativa.example")).toBe(false);
  });

  it("requires both the exact active sender and an authenticated verified domain", () => {
    expect(assessBrevoReadiness(validConfiguration)).toEqual({
      ready: true,
      reason: "ready",
    });
    expect(
      assessBrevoReadiness({
        ...validConfiguration,
        senders: [{ email: "redacao@vozativa.example", active: false }],
      }).reason
    ).toBe("sender_not_active");
    expect(
      assessBrevoReadiness({
        ...validConfiguration,
        domains: [
          {
            domain_name: "vozativa.example",
            verified: true,
            authenticated: false,
          },
        ],
      }).reason
    ).toBe("domain_not_verified");
  });

  it("fails closed when required secrets are missing", () => {
    expect(
      assessBrevoReadiness({ ...validConfiguration, apiKeyPresent: false })
    ).toEqual({ ready: false, reason: "missing_configuration" });
  });
});
