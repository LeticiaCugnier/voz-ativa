import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, or, lt } from "drizzle-orm";
import type { Request, Response } from "express";
import { authSessions, emailAccessRequests, users } from "../../drizzle/schema";
import { getDb } from "../db";
import { getSessionCookieOptions } from "../_core/cookies";

export const LOCAL_SESSION_COOKIE_NAME = "vozativa_session";
export const LOCAL_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const LAST_USED_REFRESH_MS = 5 * 60 * 1000;

export type LocalSession = {
  user: typeof users.$inferSelect;
  sessionId: number;
  accessRequestId: number;
};

export function newSessionToken() {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function isApprovalVersionCurrent(
  sessionVersion: number,
  requestVersion: number
) {
  return sessionVersion === requestVersion;
}

export function setLocalSessionCookie(res: Response, token: string) {
  res.cookie(LOCAL_SESSION_COOKIE_NAME, token, {
    ...getSessionCookieOptions({} as Request),
    maxAge: LOCAL_SESSION_TTL_MS,
  });
}

export function clearLocalSessionCookie(res: Response) {
  res.clearCookie(
    LOCAL_SESSION_COOKIE_NAME,
    getSessionCookieOptions({} as Request)
  );
}

function getLocalToken(req: Request) {
  const namePrefix = `${LOCAL_SESSION_COOKIE_NAME}=`;
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const pair = cookieHeader
    .split(";")
    .map(value => value.trim())
    .find(value => value.startsWith(namePrefix));
  const token = pair?.slice(namePrefix.length);
  return token && /^[A-Za-z0-9_-]{40,64}$/.test(token) ? token : null;
}

export async function resolveLocalSession(
  req: Request
): Promise<LocalSession | null> {
  const token = getLocalToken(req);
  if (!token) return null;
  const db = await getDb();
  if (!db) return null;

  const now = new Date();
  const [row] = await db
    .select({
      sessionId: authSessions.id,
      accessRequestId: authSessions.accessRequestId,
      sessionApprovalVersion: authSessions.approvalVersion,
      requestApprovalVersion: emailAccessRequests.approvalVersion,
      lastUsedAt: authSessions.lastUsedAt,
      user: users,
    })
    .from(authSessions)
    .innerJoin(
      emailAccessRequests,
      eq(authSessions.accessRequestId, emailAccessRequests.id)
    )
    .innerJoin(users, eq(authSessions.userId, users.id))
    .where(
      and(
        eq(authSessions.tokenHash, hashSessionToken(token)),
        eq(emailAccessRequests.status, "approved"),
        eq(authSessions.approvalVersion, emailAccessRequests.approvalVersion),
        isNull(authSessions.revokedAt),
        gt(authSessions.expiresAt, now)
      )
    )
    .limit(1);

  if (!row) return null;
  if (
    !isApprovalVersionCurrent(
      row.sessionApprovalVersion,
      row.requestApprovalVersion
    )
  ) {
    return null;
  }
  if (
    !row.lastUsedAt ||
    row.lastUsedAt.getTime() < now.getTime() - LAST_USED_REFRESH_MS
  ) {
    await db
      .update(authSessions)
      .set({ lastUsedAt: now })
      .where(
        and(
          eq(authSessions.id, row.sessionId),
          isNull(authSessions.revokedAt),
          or(
            isNull(authSessions.lastUsedAt),
            lt(
              authSessions.lastUsedAt,
              new Date(now.getTime() - LAST_USED_REFRESH_MS)
            )
          )
        )
      );
  }

  return {
    user: row.user,
    sessionId: row.sessionId,
    accessRequestId: row.accessRequestId,
  };
}
