import { and, desc, eq, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  authSessions,
  auditLogs,
  emailAccessRequests,
  emailAuthTokens,
  emailIdentities,
  InsertUser,
  permissions,
  rolePermissions,
  roles,
  User,
  userRoles,
  users,
} from "../drizzle/schema";
import {
  isAllowedRoleForAddress,
  isConfiguredOwnerAddress,
  normalizeOwnerAddress,
} from "./auth/owner";
import { DELETABLE_ACCOUNT_EMAIL } from "../shared/const";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

/** Lazy connection: importing queries never opens a DB connection by itself. */
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");

  const db = await getDb();
  if (!db) throw new Error("Database is not available");

  try {
    const values: InsertUser = { openId: user.openId };
    const updateSet: Record<string, unknown> = {};
    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    for (const field of textFields) {
      const value = user[field];
      if (value !== undefined) {
        const normalized = value ?? null;
        values[field] = normalized;
        updateSet[field] = normalized;
      }
    }

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    }

    if (!values.lastSignedIn) values.lastSignedIn = new Date();
    if (Object.keys(updateSet).length === 0)
      updateSet.lastSignedIn = new Date();

    await db
      .insert(users)
      .values(values)
      .onDuplicateKeyUpdate({ set: updateSet });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }
  const result = await db
    .select()
    .from(users)
    .where(eq(users.openId, openId))
    .limit(1);
  return result[0];
}

export async function getPermissionsForUser(
  user: Pick<User, "id" | "role" | "email">
) {
  const db = await getDb();
  if (!db) return [];
  const isPrincipal = isConfiguredOwnerAddress(user.email, ENV.ownerEmail);
  const rows = isPrincipal
    ? await db
        .selectDistinct({ key: permissions.key })
        .from(rolePermissions)
        .innerJoin(roles, eq(rolePermissions.roleId, roles.id))
        .innerJoin(
          permissions,
          eq(rolePermissions.permissionId, permissions.id)
        )
        .where(eq(roles.key, "admin"))
    : await db
        .selectDistinct({ key: permissions.key })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .innerJoin(
          rolePermissions,
          eq(userRoles.roleId, rolePermissions.roleId)
        )
        .innerJoin(
          permissions,
          eq(rolePermissions.permissionId, permissions.id)
        )
        .where(eq(userRoles.userId, user.id));
  return rows.map(permission => permission.key);
}

export async function hasAssignedRole(
  user: Pick<User, "id" | "role" | "email">,
  roleKey: string
) {
  if (
    roleKey === "admin" &&
    isConfiguredOwnerAddress(user.email, ENV.ownerEmail)
  ) {
    return true;
  }
  const db = await getDb();
  if (!db) return false;
  const [assignment] = await db
    .select({ userId: userRoles.userId })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(and(eq(userRoles.userId, user.id), eq(roles.key, roleKey)))
    .limit(1);
  return Boolean(assignment);
}

export async function hasPermission(
  user: Pick<User, "id" | "role" | "email">,
  permissionKey: string
): Promise<boolean> {
  const allowed = await getPermissionsForUser(user);
  return allowed.includes(permissionKey);
}

export async function listRoles() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const roleRows = await db.select().from(roles).orderBy(roles.name);
  const permissionRows = await db
    .select({ roleId: rolePermissions.roleId, key: permissions.key })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id));
  return roleRows.map(role => ({
    ...role,
    permissions: permissionRows
      .filter(permission => permission.roleId === role.id)
      .map(permission => permission.key),
  }));
}

export async function listUsersWithRoles() {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      lastSignedIn: users.lastSignedIn,
      createdAt: users.createdAt,
      roleId: roles.id,
      roleKey: roles.key,
      roleName: roles.name,
    })
    .from(users)
    .leftJoin(userRoles, eq(users.id, userRoles.userId))
    .leftJoin(roles, eq(userRoles.roleId, roles.id))
    .orderBy(desc(users.lastSignedIn));

  const byId = new Map<
    number,
    {
      id: number;
      name: string | null;
      email: string | null;
      isOwnerAccount: boolean;
      legacyRole: "user" | "admin";
      lastSignedIn: Date;
      createdAt: Date;
      roles: Array<{ key: string; name: string }>;
    }
  >();
  for (const row of rows) {
    const current = byId.get(row.id) ?? {
      id: row.id,
      name: row.name,
      email: row.email,
      isOwnerAccount: isConfiguredOwnerAddress(row.email, ENV.ownerEmail),
      legacyRole: row.role,
      lastSignedIn: row.lastSignedIn,
      createdAt: row.createdAt,
      roles: [],
    };
    if (row.roleId && row.roleKey && row.roleName) {
      current.roles.push({ key: row.roleKey, name: row.roleName });
    }
    if (
      current.isOwnerAccount &&
      !current.roles.some(assignedRole => assignedRole.key === "admin")
    ) {
      current.roles.push({
        key: "admin",
        name: "Administradora ou administrador (principal)",
      });
    }
    byId.set(row.id, current);
  }
  return Array.from(byId.values());
}

export async function assignRole(input: {
  userId: number;
  roleKey: string;
  assignedByUserId: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const [target] = await tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1)
      .for("update");
    const [role] = await tx
      .select()
      .from(roles)
      .where(eq(roles.key, input.roleKey))
      .limit(1);
    if (
      !target ||
      !role ||
      !isAllowedRoleForAddress(target.email, input.roleKey, ENV.ownerEmail)
    )
      return false;
    if (target.id === input.assignedByUserId && input.roleKey !== "admin")
      return false;

    const currentRoles = await tx
      .select({ roleId: userRoles.roleId, roleKey: roles.key })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.userId, input.userId));
    const removedRoles = currentRoles
      .filter(current => current.roleId !== role.id)
      .map(current => current.roleKey);
    if (removedRoles.length > 0) {
      await tx
        .delete(userRoles)
        .where(
          and(
            eq(userRoles.userId, input.userId),
            sql`${userRoles.roleId} <> ${role.id}`
          )
        );
    }
    const hasSelectedRole = currentRoles.some(
      current => current.roleId === role.id
    );
    if (!hasSelectedRole) {
      await tx.insert(userRoles).values({
        userId: input.userId,
        roleId: role.id,
        assignedByUserId: input.assignedByUserId,
      });
    }
    if (!hasSelectedRole || removedRoles.length > 0) {
      await tx.insert(auditLogs).values({
        actorUserId: input.assignedByUserId,
        action:
          removedRoles.length > 0
            ? "access.role_changed"
            : "access.role_assigned",
        entityType: "user",
        entityId: String(input.userId),
        metadata: { fromRoles: removedRoles, role: role.key },
      });
    }
    return true;
  });
}

export async function revokeRole(input: {
  userId: number;
  roleKey: string;
  actorUserId: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db.transaction(async tx => {
    const [role] = await tx
      .select()
      .from(roles)
      .where(eq(roles.key, input.roleKey))
      .limit(1);
    if (!role) return false;

    // Keep the configured owner bootstrap separate from managed role assignments.
    const [target] = await tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1);
    if (
      !target ||
      target.id === input.actorUserId ||
      isConfiguredOwnerAddress(target.email, ENV.ownerEmail)
    ) {
      return false;
    }

    const [existing] = await tx
      .select({ userId: userRoles.userId })
      .from(userRoles)
      .where(
        and(eq(userRoles.userId, input.userId), eq(userRoles.roleId, role.id))
      )
      .limit(1);
    if (!existing) return false;

    await tx
      .delete(userRoles)
      .where(
        and(eq(userRoles.userId, input.userId), eq(userRoles.roleId, role.id))
      );
    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "access.role_revoked",
      entityType: "user",
      entityId: String(input.userId),
      metadata: { role: role.key },
    });
    return true;
  });
}

export async function listAccessRequests(limit = 100) {
  const db = await getDb();
  const ownerEmail = normalizeOwnerAddress(ENV.ownerEmail);
  if (!db) throw new Error("Database is not available");
  if (!ownerEmail) throw new Error("OWNER_EMAIL is not configured");
  return db
    .select({
      id: emailAccessRequests.id,
      email: emailAccessRequests.normalizedEmail,
      displayName: emailAccessRequests.displayName,
      status: emailAccessRequests.status,
      requestedAt: emailAccessRequests.requestedAt,
      reviewedAt: emailAccessRequests.reviewedAt,
      userId: emailAccessRequests.userId,
      grantedRoleKey: roles.key,
      grantedRoleName: roles.name,
    })
    .from(emailAccessRequests)
    .leftJoin(roles, eq(emailAccessRequests.grantedRoleId, roles.id))
    .where(
      sql`LOWER(TRIM(${emailAccessRequests.normalizedEmail})) <> ${ownerEmail}`
    )
    .orderBy(desc(emailAccessRequests.requestedAt))
    .limit(Math.max(1, Math.min(limit, 200)));
}

export async function decideAccessRequest(input: {
  requestId: number;
  decision: "approve" | "reject";
  ownershipConfirmed: boolean;
  roleKey?: "admin" | "editor" | "reporter";
  justification?: string;
  actorUserId: number;
}) {
  const db = await getDb();
  const ownerEmail = normalizeOwnerAddress(ENV.ownerEmail);
  if (!db) throw new Error("Database is not available");
  if (!ownerEmail) throw new Error("OWNER_EMAIL is not configured");
  if (input.decision === "approve" && !input.ownershipConfirmed) return false;
  if (input.decision === "approve" && !input.roleKey) return false;
  if (input.decision === "reject" && !input.justification?.trim()) return false;

  return db.transaction(async tx => {
    const [request] = await tx
      .select()
      .from(emailAccessRequests)
      .where(eq(emailAccessRequests.id, input.requestId))
      .limit(1)
      .for("update");
    if (
      !request ||
      request.status !== "pending" ||
      (input.decision === "approve" &&
        !isAllowedRoleForAddress(
          request.normalizedEmail,
          input.roleKey!,
          ownerEmail
        ))
    ) {
      return false;
    }

    const [grantedRole] = await tx
      .select({ id: roles.id, key: roles.key })
      .from(roles)
      .where(
        eq(
          roles.key,
          input.decision === "approve" ? input.roleKey! : "reporter"
        )
      )
      .limit(1);
    if (!grantedRole) throw new Error("The selected role is not configured");

    const now = new Date();
    if (request.userId) {
      if (input.decision === "approve") {
        await tx.delete(userRoles).where(eq(userRoles.userId, request.userId));
        await tx.insert(userRoles).values({
          userId: request.userId,
          roleId: grantedRole.id,
          assignedByUserId: input.actorUserId,
        });
        if (request.displayName?.trim()) {
          await tx
            .update(users)
            .set({ name: request.displayName.trim() })
            .where(eq(users.id, request.userId));
        }
      }
    }
    await tx
      .update(authSessions)
      .set({ revokedAt: now })
      .where(
        and(
          eq(authSessions.accessRequestId, request.id),
          sql`${authSessions.revokedAt} IS NULL`
        )
      );
    await tx
      .update(emailAccessRequests)
      .set({
        status: input.decision === "approve" ? "approved" : "rejected",
        grantedRoleId: input.decision === "approve" ? grantedRole.id : null,
        reviewedByUserId: input.actorUserId,
        reviewedAt: now,
        approvalVersion: sql`${emailAccessRequests.approvalVersion} + 1`,
      })
      .where(eq(emailAccessRequests.id, request.id));
    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action:
        input.decision === "approve"
          ? "auth.access_approved"
          : "auth.access_rejected",
      entityType: "email_access_request",
      entityId: String(request.id),
      metadata: {
        grantedRole: input.decision === "approve" ? grantedRole.key : null,
        externalOwnershipConfirmed:
          input.decision === "approve" && input.ownershipConfirmed,
        justification:
          input.decision === "reject" ? input.justification?.trim() : undefined,
      },
    });
    return true;
  });
}

export async function deleteUserAccount(input: {
  userId: number;
  actorUserId: number;
}) {
  const db = await getDb();
  const ownerEmail = normalizeOwnerAddress(ENV.ownerEmail);
  if (!db) throw new Error("Database is not available");
  if (!ownerEmail) throw new Error("OWNER_EMAIL is not configured");

  return db.transaction(async tx => {
    const [target] = await tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, input.userId))
      .limit(1)
      .for("update");
    if (
      !target ||
      target.id === input.actorUserId ||
      normalizeOwnerAddress(target.email) !== DELETABLE_ACCOUNT_EMAIL ||
      isConfiguredOwnerAddress(target.email, ownerEmail)
    ) {
      return false;
    }

    const [ownerLinkedRequest] = await tx
      .select({ id: emailAccessRequests.id })
      .from(emailAccessRequests)
      .where(
        and(
          eq(emailAccessRequests.userId, target.id),
          sql`LOWER(TRIM(${emailAccessRequests.normalizedEmail})) = ${ownerEmail}`
        )
      )
      .limit(1);
    if (ownerLinkedRequest) return false;

    const targetEmail = normalizeOwnerAddress(target.email);
    const requestCondition = targetEmail
      ? or(
          eq(emailAccessRequests.userId, target.id),
          sql`LOWER(TRIM(${emailAccessRequests.normalizedEmail})) = ${targetEmail}`
        )
      : eq(emailAccessRequests.userId, target.id);
    const identityCondition = targetEmail
      ? or(
          eq(emailIdentities.userId, target.id),
          sql`LOWER(TRIM(${emailIdentities.normalizedEmail})) = ${targetEmail}`
        )
      : eq(emailIdentities.userId, target.id);

    await tx.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      action: "access.user_deleted",
      entityType: "user",
      entityId: String(target.id),
      metadata: {
        identityDeleted: true,
        editorialHistoryPreserved: true,
        attributionReferencesAnonymized: true,
      },
    });
    if (targetEmail) {
      await tx
        .delete(emailAuthTokens)
        .where(
          sql`LOWER(TRIM(${emailAuthTokens.normalizedEmail})) = ${targetEmail}`
        );
    }
    await tx.delete(emailIdentities).where(identityCondition);
    await tx.delete(authSessions).where(eq(authSessions.userId, target.id));
    await tx.delete(emailAccessRequests).where(requestCondition);
    await tx.delete(users).where(eq(users.id, target.id));
    return true;
  });
}

export async function appendAuditLog(input: {
  actorUserId: number | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  await db.insert(auditLogs).values({
    actorUserId: input.actorUserId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    metadata: input.metadata ?? null,
  });
}

export async function listRecentAuditLogs(limit = 50) {
  const db = await getDb();
  if (!db) throw new Error("Database is not available");
  return db
    .select({
      id: auditLogs.id,
      actorUserId: auditLogs.actorUserId,
      actorName: users.name,
      action: auditLogs.action,
      entityType: auditLogs.entityType,
      entityId: auditLogs.entityId,
      metadata: auditLogs.metadata,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .leftJoin(users, eq(auditLogs.actorUserId, users.id))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
}
