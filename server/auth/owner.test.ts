import { describe, expect, it } from "vitest";
import {
  isAllowedRoleForAddress,
  isConfiguredOwnerAddress,
} from "./owner";

const owner = "vozativacontato@gmail.com";

describe("multi-admin role policy", () => {
  it("normalizes the configured principal address before comparing", () => {
    expect(isConfiguredOwnerAddress(" VOZATIVACONTATO@GMAIL.COM ", owner)).toBe(true);
    expect(isConfiguredOwnerAddress("reporter@example.com", owner)).toBe(false);
  });

  it("fails closed when no configured principal address exists", () => {
    expect(isConfiguredOwnerAddress(owner, "")).toBe(false);
    expect(isAllowedRoleForAddress(owner, "admin", "")).toBe(false);
  });

  it("keeps the configured principal exclusively in the admin role", () => {
    expect(isAllowedRoleForAddress(owner, "admin", owner)).toBe(true);
    expect(isAllowedRoleForAddress(owner, "editor", owner)).toBe(false);
    expect(isAllowedRoleForAddress(owner, "reporter", owner)).toBe(false);
  });

  it("allows an admin to grant any known role to another identity", () => {
    expect(isAllowedRoleForAddress("editor@example.com", "reporter", owner)).toBe(true);
    expect(isAllowedRoleForAddress("editor@example.com", "editor", owner)).toBe(true);
    expect(isAllowedRoleForAddress("editor@example.com", "admin", owner)).toBe(true);
    expect(isAllowedRoleForAddress("editor@example.com", "superadmin", owner)).toBe(false);
    expect(isAllowedRoleForAddress(null, "admin", owner)).toBe(false);
  });
});
