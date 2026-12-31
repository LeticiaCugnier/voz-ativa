import { describe, expect, it } from "vitest";
import type { TrpcContext } from "./_core/context";
import { appRouter } from "./routers";

const now = new Date();

function makeContext(user: TrpcContext["user"]): TrpcContext {
  return {
    user,
    sessionId: user ? 1 : null,
    accessRequestId: user ? 1 : null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => undefined } as unknown as TrpcContext["res"],
  };
}

const unprivilegedUser: NonNullable<TrpcContext["user"]> = {
  id: 2_000_000_000,
  openId: null,
  name: "Conta sem permissões",
  email: null,
  loginMethod: "local_password",
  role: "user",
  createdAt: now,
  updatedAt: now,
  lastSignedIn: now,
};

describe("server-side editorial access control", () => {
  it("keeps public identity queries available to logged-out visitors", async () => {
    const caller = appRouter.createCaller(makeContext(null));
    await expect(caller.auth.me()).resolves.toBeNull();
  });

  it("does not grant admin access to an authenticated account without assigned roles", async () => {
    const caller = appRouter.createCaller(makeContext(unprivilegedUser));
    await expect(caller.auth.access()).resolves.toMatchObject({
      isConfiguredOwner: false,
      canAccessAdmin: false,
      canPublish: false,
      permissions: [],
    });
  });

  it("does not treat the legacy users.role field as an assigned admin role", async () => {
    const legacyAdmin = { ...unprivilegedUser, role: "admin" as const };
    const caller = appRouter.createCaller(makeContext(legacyAdmin));
    await expect(caller.auth.access()).resolves.toMatchObject({
      canAccessAdmin: false,
      canPublish: false,
      permissions: [],
    });
  });

  it("rejects role management on the backend for an authenticated non-admin", async () => {
    const caller = appRouter.createCaller(makeContext(unprivilegedUser));
    await expect(
      caller.admin.assignRole({ userId: 2_000_000_001, roleKey: "admin" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects the private panel for an unauthenticated visitor", async () => {
    const caller = appRouter.createCaller(makeContext(null));
    await expect(caller.admin.listUsers()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("rejects access-request viewing and account deletion for non-owners", async () => {
    const caller = appRouter.createCaller(makeContext(unprivilegedUser));
    await expect(caller.admin.listAccessRequests()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      caller.admin.deleteUser({ userId: 2_000_000_001 })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.admin.listUsers()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("rejects editorial list access for an authenticated account without news permissions", async () => {
    const caller = appRouter.createCaller(makeContext(unprivilegedUser));
    await expect(caller.editorial.list()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
