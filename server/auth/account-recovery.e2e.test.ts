import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  authLoginAttempts,
  authSessions,
  emailAccessRequests,
  emailAuthTokens,
  emailChangeTokens,
  roles,
  userRoles,
  users,
} from "../../drizzle/schema";
import { appRouter } from "../routers";
import { getDb } from "../db";
import { hashPassword } from "./password";

const mail = vi.hoisted(() => ({ texts: [] as string[] }));
vi.mock("../email/brevo", async importOriginal => {
  const actual = await importOriginal<typeof import("../email/brevo")>();
  return {
    ...actual,
    getBrevoReadiness: vi.fn(async () => ({ ready: true, reason: "ready" as const })),
    sendAccountEmail: vi.fn(async (input: { text: string }) => {
      mail.texts.push(input.text);
      return true;
    }),
  };
});

const enabled = process.env.MANUS_WEBDEV_TEST_ACTIVE === "1";
const tokenHash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const caller = (user: unknown = null) =>
  appRouter.createCaller({
    req: {
      headers: {},
      ip: "127.0.0.1",
      socket: { remoteAddress: "127.0.0.1" },
    } as never,
    res: { cookie: vi.fn(), clearCookie: vi.fn() } as never,
    user: user as never,
    sessionId: null,
    accessRequestId: null,
  });

function tokenFromLastEmail(path: string) {
  const text = mail.texts.at(-1) ?? "";
  const link = text.match(/https:\/\/[^\s]+/)?.[0];
  expect(link).toBeTruthy();
  const url = new URL(link!);
  expect(url.pathname).toBe(path);
  return url.searchParams.get("token") ?? "";
}

describe.skipIf(!enabled)("account recovery integration/API E2E", () => {
  afterEach(() => {
    mail.texts.length = 0;
    vi.unstubAllEnvs();
  });

  it("uses one-time tokens, revokes sessions, requires profile completion and preserves RBAC", async () => {
    vi.stubEnv("APP_PUBLIC_ORIGIN", "https://account-test.example");
    const db = await getDb();
    if (!db) throw new Error("An isolated database is required");

    const now = new Date();
    const email = `recovery-${now.getTime()}@example.test`;
    const newEmail = `recovery-new-${now.getTime()}@example.test`;
    let userId: number | null = null;
    let requestId: number | null = null;

    try {
      const passwordHash = await hashPassword("OldPassword!234");
      const [createdUser] = await db
        .insert(users)
        .values({ name: "Conta antiga", email, loginMethod: "local_password", role: "user" })
        .$returningId();
      if (!createdUser) throw new Error("Could not create account fixture");
      userId = createdUser.id;

      const [createdRequest] = await db
        .insert(emailAccessRequests)
        .values({
          normalizedEmail: email,
          passwordHash,
          status: "approved",
          userId,
          reviewedAt: now,
        })
        .$returningId();
      if (!createdRequest) throw new Error("Could not create request fixture");
      requestId = createdRequest.id;

      const [reporterRole] = await db
        .select()
        .from(roles)
        .where(eq(roles.key, "reporter"))
        .limit(1);
      if (reporterRole) {
        await db.insert(userRoles).values({
          userId,
          roleId: reporterRole.id,
          assignedByUserId: null,
        });
      }
      const rolesBefore = await db
        .select()
        .from(userRoles)
        .where(eq(userRoles.userId, userId));

      await db.insert(authSessions).values({
        accessRequestId: requestId,
        userId,
        tokenHash: tokenHash(`pre-reset-session-${now.getTime()}`),
        approvalVersion: 0,
        expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      });

      const api = caller();
      const eligibleResult = await api.auth.requestPasswordReset({ email });
      const unknownResult = await api.auth.requestPasswordReset({
        email: `missing-${now.getTime()}@example.test`,
      });
      expect(eligibleResult.message).toBe(unknownResult.message);
      expect(mail.texts).toHaveLength(1);
      const resetToken = tokenFromLastEmail("/admin/account/reset");
      expect(resetToken).toBeTruthy();

      const expiredResetToken = `expired-reset-${now.getTime()}`;
      await db.insert(emailAuthTokens).values({
        normalizedEmail: email,
        tokenHash: tokenHash(expiredResetToken),
        purpose: "password_reset",
        createdAt: new Date(now.getTime() - 60_000),
        expiresAt: new Date(now.getTime() - 1_000),
      });
      expect(await api.auth.validatePasswordResetToken({ token: "invented" })).toEqual({ valid: false });
      expect(await api.auth.validatePasswordResetToken({ token: expiredResetToken })).toEqual({ valid: false });
      await expect(api.auth.completePasswordReset({ token: "invented", password: "NewPassword!456" })).rejects.toThrow();
      await expect(api.auth.completePasswordReset({ token: expiredResetToken, password: "NewPassword!456" })).rejects.toThrow();
      expect(await api.auth.validatePasswordResetToken({ token: resetToken })).toEqual({ valid: true });

      await api.auth.completePasswordReset({ token: resetToken, password: "NewPassword!456" });
      expect(await api.auth.validatePasswordResetToken({ token: resetToken })).toEqual({ valid: false });
      await expect(api.auth.completePasswordReset({ token: resetToken, password: "AnotherPassword!789" })).rejects.toThrow();

      const [afterReset] = await db.select().from(users).where(eq(users.id, userId));
      expect(afterReset.profileUpdateRequired).toBe(true);
      expect(afterReset.role).toBe("user");
      expect(await db.select().from(userRoles).where(eq(userRoles.userId, userId))).toEqual(rolesBefore);
      const [oldSession] = await db
        .select()
        .from(authSessions)
        .where(eq(authSessions.userId, userId))
        .limit(1);
      expect(oldSession.revokedAt).toBeInstanceOf(Date);
      const [updatedRequest] = await db
        .select()
        .from(emailAccessRequests)
        .where(eq(emailAccessRequests.id, requestId));
      expect(updatedRequest.approvalVersion).toBe(1);

      await expect(api.auth.requestAccess({
        displayName: "Tentativa duplicada",
        email,
        password: "DuplicatePassword!123",
      })).resolves.toMatchObject({ message: expect.stringContaining("já possui conta") });
      expect(await db.select().from(emailAccessRequests).where(eq(emailAccessRequests.normalizedEmail, email))).toHaveLength(1);

      await expect(api.auth.login({ email, password: "OldPassword!234" })).rejects.toThrow();
      const loginResult = await api.auth.login({ email, password: "NewPassword!456" });
      expect(loginResult.status).toBe("authenticated");

      const incompleteCaller = caller(afterReset);
      await expect(incompleteCaller.editorial.list()).rejects.toMatchObject({
        message: "Atualize seu nome e telefone para continuar.",
      });
      await expect(incompleteCaller.auth.updateProfile({
        name: " ",
        phone: "",
        reporterSignature: null,
        editorialSignature: null,
      })).rejects.toThrow();

      await incompleteCaller.auth.updateProfile({
        name: "Repórter de teste",
        phone: "+55 11 90000-0000",
        reporterSignature: "Assinatura de repórter",
        editorialSignature: "Assinatura editorial",
      });
      const [profile] = await db.select().from(users).where(eq(users.id, userId));
      expect(profile).toMatchObject({
        name: "Repórter de teste",
        phone: "+55 11 90000-0000",
        reporterSignature: "Assinatura de repórter",
        editorialSignature: "Assinatura editorial",
        profileUpdateRequired: false,
        role: "user",
      });
      await expect(caller(profile).editorial.list()).resolves.toBeDefined();
      expect(await db.select().from(userRoles).where(eq(userRoles.userId, userId))).toEqual(rolesBefore);

      await expect(caller(profile).auth.requestEmailChange({
        newEmail,
        currentPassword: "WrongPassword!123",
      })).rejects.toThrow();
      await caller(profile).auth.requestEmailChange({
        newEmail,
        currentPassword: "NewPassword!456",
      });
      const emailToken = tokenFromLastEmail("/admin/account/confirm-email");
      expect(emailToken).toBeTruthy();

      const expiredEmailToken = `expired-email-${now.getTime()}`;
      await db.insert(emailChangeTokens).values({
        userId,
        normalizedEmail: `expired-${now.getTime()}@example.test`,
        tokenHash: tokenHash(expiredEmailToken),
        createdAt: new Date(now.getTime() - 60_000),
        expiresAt: new Date(now.getTime() - 1_000),
      });
      await expect(api.auth.confirmEmailChange({ token: "invalid-email-token" })).rejects.toThrow();
      await expect(api.auth.confirmEmailChange({ token: expiredEmailToken })).rejects.toThrow();
      await api.auth.confirmEmailChange({ token: emailToken });
      await expect(api.auth.confirmEmailChange({ token: emailToken })).rejects.toThrow();

      const [changedUser] = await db.select().from(users).where(eq(users.id, userId));
      const [changedRequest] = await db
        .select()
        .from(emailAccessRequests)
        .where(eq(emailAccessRequests.id, requestId));
      expect(changedUser.email).toBe(newEmail);
      expect(changedRequest.normalizedEmail).toBe(newEmail);
      expect(changedUser.role).toBe("user");
      expect(changedUser.profileUpdateRequired).toBe(false);
      expect(await db.select().from(userRoles).where(eq(userRoles.userId, userId))).toEqual(rolesBefore);
      expect(await db.select().from(authLoginAttempts).where(eq(authLoginAttempts.emailHash, "not-the-hash"))).toHaveLength(0);
      await expect(caller().auth.login({ email: newEmail, password: "NewPassword!456" })).resolves.toMatchObject({ status: "authenticated" });
    } finally {
      if (userId) {
        await db.delete(authSessions).where(eq(authSessions.userId, userId));
        await db.delete(emailAuthTokens).where(eq(emailAuthTokens.normalizedEmail, email));
        await db.delete(emailChangeTokens).where(eq(emailChangeTokens.userId, userId));
        await db.delete(userRoles).where(eq(userRoles.userId, userId));
      }
      if (requestId) {
        await db.delete(emailAccessRequests).where(eq(emailAccessRequests.id, requestId));
      }
      if (userId) await db.delete(users).where(eq(users.id, userId));
    }
  });
});
