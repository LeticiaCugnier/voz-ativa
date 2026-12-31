import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import {
  auditLogs,
  authSessions,
  emailAccessRequests,
  emailAuthTokens,
  emailChangeTokens,
  users,
} from "../../drizzle/schema";
import { getDb } from "../db";
import { ENV } from "../_core/env";
import { sendAccountEmail } from "../email/brevo";
import { hashPassword, normalizeEmail, verifyPassword } from "./password";
import { registerAuthAttempt } from "./repository";

export const GENERIC_RECOVERY_MESSAGE =
  "Se houver uma conta elegível para este endereço, você receberá instruções por e-mail.";
const hashToken = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const createToken = () => randomBytes(32).toString("base64url");
const TOKEN_TTL_MS = 30 * 60 * 1000;

export async function requestPasswordReset(email: string, ip: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const normalizedEmail = normalizeEmail(email);
  const allowed = await registerAuthAttempt({
    email: normalizedEmail,
    ip,
    action: "password_reset",
  });
  if (!allowed) return { message: GENERIC_RECOVERY_MESSAGE };

  const [request] = await db
    .select()
    .from(emailAccessRequests)
    .where(eq(emailAccessRequests.normalizedEmail, normalizedEmail))
    .limit(1);
  if (
    request?.status !== "approved" ||
    !request.passwordHash ||
    !request.userId
  ) {
    return { message: GENERIC_RECOVERY_MESSAGE };
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, request.userId))
    .limit(1);
  if (!user?.email || normalizeEmail(user.email) !== normalizedEmail) {
    return { message: GENERIC_RECOVERY_MESSAGE };
  }

  const clearToken = createToken();
  const tokenHash = hashToken(clearToken);
  const now = new Date();
  await db.transaction(async tx => {
    await tx
      .delete(emailAuthTokens)
      .where(
        and(
          eq(emailAuthTokens.normalizedEmail, normalizedEmail),
          eq(emailAuthTokens.purpose, "password_reset")
        )
      );
    await tx.insert(emailAuthTokens).values({
      normalizedEmail,
      tokenHash,
      purpose: "password_reset",
      createdAt: now,
      expiresAt: new Date(now.getTime() + TOKEN_TTL_MS),
    });
  });

  const origin = ENV.configuredPublicOrigin.replace(/\/$/, "");
  const sent = await sendAccountEmail({
    to: normalizedEmail,
    subject: "Recuperação de senha — VOZ ATIVA",
    text: `Para redefinir sua senha, acesse: ${origin}/admin/account/reset?token=${encodeURIComponent(clearToken)}`,
  });
  if (!sent) {
    await db.delete(emailAuthTokens).where(eq(emailAuthTokens.tokenHash, tokenHash));
  }
  return { message: GENERIC_RECOVERY_MESSAGE };
}

export async function validatePasswordResetToken(clearToken: string) {
  const db = await getDb();
  if (!db || !clearToken) return { valid: false };
  const [row] = await db
    .select({ id: emailAuthTokens.id })
    .from(emailAuthTokens)
    .innerJoin(
      emailAccessRequests,
      eq(emailAuthTokens.normalizedEmail, emailAccessRequests.normalizedEmail)
    )
    .where(
      and(
        eq(emailAuthTokens.tokenHash, hashToken(clearToken)),
        eq(emailAuthTokens.purpose, "password_reset"),
        isNull(emailAuthTokens.consumedAt),
        gt(emailAuthTokens.expiresAt, new Date()),
        eq(emailAccessRequests.status, "approved"),
        sql`${emailAccessRequests.passwordHash} is not null`,
        sql`${emailAccessRequests.userId} is not null`
      )
    )
    .limit(1);
  return { valid: Boolean(row) };
}

export async function completePasswordReset(
  clearToken: string,
  password: string
) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const nextPasswordHash = await hashPassword(password);
  const now = new Date();

  await db.transaction(async tx => {
    const [entry] = await tx
      .select()
      .from(emailAuthTokens)
      .where(
        and(
          eq(emailAuthTokens.tokenHash, hashToken(clearToken)),
          eq(emailAuthTokens.purpose, "password_reset"),
          isNull(emailAuthTokens.consumedAt),
          gt(emailAuthTokens.expiresAt, now)
        )
      )
      .limit(1)
      .for("update");
    if (!entry) throw new Error("INVALID_RESET_TOKEN");

    const [request] = await tx
      .select()
      .from(emailAccessRequests)
      .where(eq(emailAccessRequests.normalizedEmail, entry.normalizedEmail))
      .limit(1)
      .for("update");
    if (
      !request ||
      request.status !== "approved" ||
      !request.userId ||
      !request.passwordHash
    ) {
      throw new Error("INVALID_RESET_TOKEN");
    }

    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, request.userId))
      .limit(1)
      .for("update");
    if (!user?.email || normalizeEmail(user.email) !== entry.normalizedEmail) {
      throw new Error("INVALID_RESET_TOKEN");
    }

    await tx
      .update(emailAccessRequests)
      .set({
        passwordHash: nextPasswordHash,
        approvalVersion: request.approvalVersion + 1,
      })
      .where(eq(emailAccessRequests.id, request.id));
    await tx
      .update(users)
      .set({ profileUpdateRequired: true })
      .where(eq(users.id, user.id));
    await tx
      .update(authSessions)
      .set({ revokedAt: now })
      .where(
        and(eq(authSessions.userId, user.id), isNull(authSessions.revokedAt))
      );
    await tx
      .update(emailAuthTokens)
      .set({ consumedAt: now })
      .where(
        and(
          eq(emailAuthTokens.normalizedEmail, entry.normalizedEmail),
          eq(emailAuthTokens.purpose, "password_reset"),
          isNull(emailAuthTokens.consumedAt)
        )
      );
    await tx.insert(auditLogs).values({
      actorUserId: user.id,
      action: "auth.password_reset",
      entityType: "user",
      entityId: String(user.id),
      metadata: null,
    });
  });
}

export async function updateOwnProfile(
  userId: number,
  input: {
    name: string;
    phone: string;
    reporterSignature: string | null;
    editorialSignature: string | null;
  }
) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  return db.transaction(async tx => {
    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .for("update");
    if (!user) throw new Error("USER_NOT_FOUND");

    const name = input.name.trim();
    const phone = input.phone.trim();
    if (user.profileUpdateRequired && (!name || !phone)) {
      throw new Error("PROFILE_INCOMPLETE");
    }
    await tx
      .update(users)
      .set({
        name,
        phone: phone || null,
        reporterSignature: input.reporterSignature?.trim() || null,
        editorialSignature: input.editorialSignature?.trim() || null,
        profileUpdateRequired: false,
      })
      .where(eq(users.id, userId));
    await tx.insert(auditLogs).values({
      actorUserId: userId,
      action: "auth.profile_updated",
      entityType: "user",
      entityId: String(userId),
      metadata: null,
    });
    return {
      name,
      phone: phone || null,
      reporterSignature: input.reporterSignature?.trim() || null,
      editorialSignature: input.editorialSignature?.trim() || null,
      profileUpdateRequired: false,
    };
  });
}

export async function changeOwnPassword(
  userId: number,
  currentPassword: string,
  nextPassword: string
) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user?.email) throw new Error("UNAUTHORIZED");

  const normalizedEmail = normalizeEmail(user.email);
  const [request] = await db
    .select()
    .from(emailAccessRequests)
    .where(eq(emailAccessRequests.normalizedEmail, normalizedEmail))
    .limit(1);
  if (
    request?.status !== "approved" ||
    !request.passwordHash ||
    !(await verifyPassword(currentPassword, request.passwordHash))
  ) {
    throw new Error("BAD_CURRENT_PASSWORD");
  }

  const nextPasswordHash = await hashPassword(nextPassword);
  const now = new Date();
  await db.transaction(async tx => {
    const [lockedRequest] = await tx
      .select()
      .from(emailAccessRequests)
      .where(eq(emailAccessRequests.id, request.id))
      .limit(1)
      .for("update");
    if (
      !lockedRequest ||
      lockedRequest.status !== "approved" ||
      lockedRequest.passwordHash !== request.passwordHash
    ) {
      throw new Error("BAD_CURRENT_PASSWORD");
    }
    await tx
      .update(emailAccessRequests)
      .set({
        passwordHash: nextPasswordHash,
        approvalVersion: lockedRequest.approvalVersion + 1,
      })
      .where(eq(emailAccessRequests.id, lockedRequest.id));
    await tx
      .update(authSessions)
      .set({ revokedAt: now })
      .where(
        and(eq(authSessions.userId, userId), isNull(authSessions.revokedAt))
      );
  });
}

export async function requestOwnEmailChange(
  userId: number,
  newEmail: string,
  currentPassword: string,
  ip: string
) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user?.email) throw new Error("EMAIL_UNAVAILABLE");

  const currentEmail = normalizeEmail(user.email);
  const allowed = await registerAuthAttempt({
    email: currentEmail,
    ip,
    action: "email_change",
  });
  if (!allowed) throw new Error("TOO_MANY_REQUESTS");

  const normalizedEmail = normalizeEmail(newEmail);
  if (currentEmail === normalizedEmail) throw new Error("EMAIL_UNAVAILABLE");
  const [request] = await db
    .select()
    .from(emailAccessRequests)
    .where(eq(emailAccessRequests.normalizedEmail, currentEmail))
    .limit(1);
  if (
    request?.status !== "approved" ||
    request.userId !== userId ||
    !request.passwordHash ||
    !(await verifyPassword(currentPassword, request.passwordHash))
  ) {
    throw new Error("BAD_CURRENT_PASSWORD");
  }

  const [userCollision] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(trim(${users.email})) = ${normalizedEmail}`)
    .limit(1);
  const [requestCollision] = await db
    .select({ id: emailAccessRequests.id })
    .from(emailAccessRequests)
    .where(eq(emailAccessRequests.normalizedEmail, normalizedEmail))
    .limit(1);
  if (userCollision || (requestCollision && requestCollision.id !== request.id)) {
    throw new Error("EMAIL_UNAVAILABLE");
  }

  const clearToken = createToken();
  const tokenHash = hashToken(clearToken);
  const now = new Date();
  await db.transaction(async tx => {
    await tx.delete(emailChangeTokens).where(eq(emailChangeTokens.userId, userId));
    await tx.insert(emailChangeTokens).values({
      userId,
      normalizedEmail,
      tokenHash,
      createdAt: now,
      expiresAt: new Date(now.getTime() + TOKEN_TTL_MS),
    });
  });

  const origin = ENV.configuredPublicOrigin.replace(/\/$/, "");
  const sent = await sendAccountEmail({
    to: normalizedEmail,
    subject: "Confirme seu novo e-mail — VOZ ATIVA",
    text: `Confirme a alteração de e-mail: ${origin}/admin/account/confirm-email?token=${encodeURIComponent(clearToken)}`,
  });
  if (!sent) {
    await db.delete(emailChangeTokens).where(eq(emailChangeTokens.tokenHash, tokenHash));
    throw new Error("EMAIL_UNAVAILABLE");
  }
}

export async function confirmOwnEmailChange(clearToken: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const now = new Date();

  await db.transaction(async tx => {
    const [entry] = await tx
      .select()
      .from(emailChangeTokens)
      .where(
        and(
          eq(emailChangeTokens.tokenHash, hashToken(clearToken)),
          isNull(emailChangeTokens.consumedAt),
          gt(emailChangeTokens.expiresAt, now)
        )
      )
      .limit(1)
      .for("update");
    if (!entry) throw new Error("INVALID_EMAIL_TOKEN");

    const [user] = await tx
      .select()
      .from(users)
      .where(eq(users.id, entry.userId))
      .limit(1)
      .for("update");
    const [request] = await tx
      .select()
      .from(emailAccessRequests)
      .where(eq(emailAccessRequests.userId, entry.userId))
      .limit(1)
      .for("update");
    if (!user?.email || !request || request.status !== "approved") {
      throw new Error("INVALID_EMAIL_TOKEN");
    }

    const [userCollision] = await tx
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(trim(${users.email})) = ${entry.normalizedEmail}`)
      .limit(1);
    const [requestCollision] = await tx
      .select({ id: emailAccessRequests.id })
      .from(emailAccessRequests)
      .where(eq(emailAccessRequests.normalizedEmail, entry.normalizedEmail))
      .limit(1);
    if (
      userCollision ||
      (requestCollision && requestCollision.id !== request.id)
    ) {
      throw new Error("INVALID_EMAIL_TOKEN");
    }

    await tx
      .update(users)
      .set({ email: entry.normalizedEmail })
      .where(eq(users.id, user.id));
    await tx
      .update(emailAccessRequests)
      .set({
        normalizedEmail: entry.normalizedEmail,
        approvalVersion: request.approvalVersion + 1,
      })
      .where(eq(emailAccessRequests.id, request.id));
    await tx
      .update(authSessions)
      .set({ revokedAt: now })
      .where(
        and(eq(authSessions.userId, user.id), isNull(authSessions.revokedAt))
      );
    await tx
      .update(emailChangeTokens)
      .set({ consumedAt: now })
      .where(
        and(
          eq(emailChangeTokens.userId, user.id),
          isNull(emailChangeTokens.consumedAt)
        )
      );
    await tx.insert(auditLogs).values({
      actorUserId: user.id,
      action: "auth.email_changed",
      entityType: "user",
      entityId: String(user.id),
      metadata: { emailChanged: true },
    });
  });
}
