import { and, eq, gt, lt, sql } from "drizzle-orm";
import {
  auditLogs,
  authLoginAttempts,
  authSessions,
  emailAccessRequests,
  roles,
  userRoles,
  users,
} from "../../drizzle/schema";
import { getDb } from "../db";
import { ENV } from "../_core/env";
import { isAllowedRoleForAddress } from "./owner";
import { hashRateLimitKey, normalizeEmail } from "./password";

export type AuthAction =
  | "login"
  | "access_request"
  | "password_reset"
  | "email_change";

const WINDOW_MS = 15 * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;
const LIMITS: Record<AuthAction, { email: number; ip: number }> = {
  login: { email: 8, ip: 40 },
  access_request: { email: 4, ip: 20 },
  password_reset: { email: 4, ip: 20 },
  email_change: { email: 4, ip: 20 },
};

function numericCount(value: unknown) {
  return Number(value ?? 0);
}

export async function registerAuthAttempt(input: {
  email: string;
  ip: string;
  action: AuthAction;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  const emailHash = hashRateLimitKey("email", normalizeEmail(input.email));
  const ipHash = hashRateLimitKey("ip", input.ip.trim() || "unknown");
  const now = new Date();
  const windowStart = new Date(now.getTime() - WINDOW_MS);
  const expiresAt = new Date(now.getTime() + RETENTION_MS);
  const limits = LIMITS[input.action];

  return db.transaction(async tx => {
    await tx
      .delete(authLoginAttempts)
      .where(lt(authLoginAttempts.expiresAt, now));

    const [emailCount] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(authLoginAttempts)
      .where(
        and(
          eq(authLoginAttempts.emailHash, emailHash),
          eq(authLoginAttempts.action, input.action),
          gt(authLoginAttempts.attemptedAt, windowStart)
        )
      );
    const [ipCount] = await tx
      .select({ count: sql<number>`count(*)` })
      .from(authLoginAttempts)
      .where(
        and(
          eq(authLoginAttempts.ipHash, ipHash),
          eq(authLoginAttempts.action, input.action),
          gt(authLoginAttempts.attemptedAt, windowStart)
        )
      );

    if (
      numericCount(emailCount?.count) >= limits.email ||
      numericCount(ipCount?.count) >= limits.ip
    ) {
      return false;
    }

    await tx.insert(authLoginAttempts).values({
      emailHash,
      ipHash,
      action: input.action,
      attemptedAt: now,
      expiresAt,
    });
    return true;
  });
}

export function isDuplicateKeyError(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; errno?: unknown };
  return candidate.code === "ER_DUP_ENTRY" || candidate.errno === 1062;
}

export async function findAccessRequest(normalizedEmail: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const [request] = await db
    .select()
    .from(emailAccessRequests)
    .where(eq(emailAccessRequests.normalizedEmail, normalizedEmail))
    .limit(1);
  return request;
}

export async function insertPendingAccessRequest(input: {
  displayName: string;
  normalizedEmail: string;
  passwordHash: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  try {
    return await db.transaction(async tx => {
      const [existingUser] = await tx
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(trim(${users.email})) = ${input.normalizedEmail}`)
        .limit(1)
        .for("update");
      if (existingUser) return null;
      const [created] = await tx
        .insert(emailAccessRequests)
        .values({
          normalizedEmail: input.normalizedEmail,
          displayName: input.displayName.trim(),
          passwordHash: input.passwordHash,
          status: "pending",
        })
        .$returningId();
      if (!created) throw new Error("Access request insert returned no id");

      await tx.insert(auditLogs).values({
        actorUserId: null,
        action: "auth.access_requested",
        entityType: "email_access_request",
        entityId: String(created.id),
        metadata: { method: "local_password" },
      });
      return created.id;
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) return null;
    throw error;
  }
}

export async function createApprovedSession(input: {
  normalizedEmail: string;
  expectedPasswordHash: string;
  tokenHash: string;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 12 * 60 * 60 * 1000);

  return db.transaction(async tx => {
    const [request] = await tx
      .select()
      .from(emailAccessRequests)
      .where(eq(emailAccessRequests.normalizedEmail, input.normalizedEmail))
      .limit(1)
      .for("update");

    if (
      !request ||
      request.status !== "approved" ||
      !request.reviewedAt ||
      request.passwordHash !== input.expectedPasswordHash
    ) {
      return null;
    }

    if (request.grantedRoleId) {
      const [grantedRole] = await tx
        .select({ key: roles.key })
        .from(roles)
        .where(eq(roles.id, request.grantedRoleId))
        .limit(1);
      if (
        !grantedRole ||
        !isAllowedRoleForAddress(
          request.normalizedEmail,
          grantedRole.key,
          ENV.ownerEmail
        )
      ) {
        return null;
      }
    }

    let userId = request.userId;
    let existingUserName: string | null = null;
    if (userId) {
      const [existingUser] = await tx
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!existingUser) userId = null;
      else existingUserName = existingUser.name;
    }

    if (!userId) {
      const [createdUser] = await tx
        .insert(users)
        .values({
          openId: null,
          name: request.displayName?.trim() || null,
          email: request.normalizedEmail,
          loginMethod: "local_password",
          role: "user",
          lastSignedIn: now,
        })
        .$returningId();
      if (!createdUser) throw new Error("Local user insert returned no id");
      userId = createdUser.id;
      await tx
        .update(emailAccessRequests)
        .set({ userId })
        .where(eq(emailAccessRequests.id, request.id));
      if (request.grantedRoleId) {
        await tx.insert(userRoles).values({
          userId,
          roleId: request.grantedRoleId,
          assignedByUserId: request.reviewedByUserId,
        });
      }
    } else {
      await tx
        .update(users)
        .set({
          lastSignedIn: now,
          ...(existingUserName || !request.displayName?.trim()
            ? {}
            : { name: request.displayName.trim() }),
        })
        .where(eq(users.id, userId));
      if (request.userId !== userId) {
        await tx
          .update(emailAccessRequests)
          .set({ userId })
          .where(eq(emailAccessRequests.id, request.id));
      }
    }

    const [createdSession] = await tx
      .insert(authSessions)
      .values({
        accessRequestId: request.id,
        userId,
        tokenHash: input.tokenHash,
        approvalVersion: request.approvalVersion,
        createdAt: now,
        expiresAt,
      })
      .$returningId();
    if (!createdSession) throw new Error("Session insert returned no id");

    await tx.insert(auditLogs).values({
      actorUserId: userId,
      action: "auth.local_login",
      entityType: "auth_session",
      entityId: String(createdSession.id),
      metadata: { method: "local_password" },
    });

    return {
      userId,
      sessionId: createdSession.id,
      accessRequestId: request.id,
      expiresAt,
    };
  });
}

export async function revokeAuthSession(input: {
  sessionId: number;
  userId: number | null;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const now = new Date();

  await db.transaction(async tx => {
    await tx
      .update(authSessions)
      .set({ revokedAt: now })
      .where(
        and(
          eq(authSessions.id, input.sessionId),
          sql`${authSessions.revokedAt} is null`
        )
      );
    await tx.insert(auditLogs).values({
      actorUserId: input.userId,
      action: "auth.logout",
      entityType: "auth_session",
      entityId: String(input.sessionId),
      metadata: null,
    });
  });
}
