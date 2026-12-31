import { and, eq, isNull } from "drizzle-orm";
import {
  auditLogs,
  authSessions,
  emailAccessRequests,
  roles,
  userRoles,
} from "../drizzle/schema";
import { getDb } from "../server/db";
import { ENV } from "../server/_core/env";
import {
  hashPassword,
  meetsPasswordPolicy,
  normalizeEmail,
} from "../server/auth/password";

function readHidden(prompt: string) {
  return new Promise<string>((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY || typeof input.setRawMode !== "function") {
      reject(new Error("Este comando exige um terminal interativo."));
      return;
    }

    process.stdout.write(prompt);
    input.setRawMode(true);
    input.resume();
    let value = "";

    const onData = (chunk: Buffer | string) => {
      const text = String(chunk);
      for (const character of text) {
        if (character === "\u0003") {
          cleanup();
          reject(new Error("Operação cancelada."));
          return;
        }
        if (character === "\r" || character === "\n") {
          cleanup();
          resolve(value);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = value.slice(0, -1);
        } else if (character >= " ") {
          value += character;
        }
      }
    };

    const cleanup = () => {
      input.setRawMode(false);
      input.pause();
      input.removeListener("data", onData);
      process.stdout.write("\n");
    };
    input.on("data", onData);
  });
}

async function main() {
  const ownerEmail = normalizeEmail(ENV.ownerEmail);
  if (!ownerEmail)
    throw new Error("OWNER_EMAIL não está configurado como segredo protegido.");

  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");

  try {
    const [request] = await db
      .select()
      .from(emailAccessRequests)
      .where(eq(emailAccessRequests.normalizedEmail, ownerEmail))
      .limit(1);
    if (!request || request.status !== "approved") {
      throw new Error("A conta proprietária não está aprovada no banco.");
    }

    const [adminRole] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.key, "admin"))
      .limit(1);
    if (!adminRole) throw new Error("A função admin não existe no banco.");

    let isAdmin = request.grantedRoleId === adminRole.id;
    if (request.userId) {
      const [assignment] = await db
        .select({ userId: userRoles.userId })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .where(
          and(eq(userRoles.userId, request.userId), eq(roles.key, "admin"))
        )
        .limit(1);
      isAdmin = isAdmin && Boolean(assignment);
    }
    if (!isAdmin) {
      throw new Error(
        "A conta proprietária não possui a função admin aprovada."
      );
    }

    const first = await readHidden("Nova senha (entrada oculta): ");
    const second = await readHidden("Repita a nova senha: ");
    if (first !== second) throw new Error("As senhas não coincidem.");
    if (!meetsPasswordPolicy(first)) {
      throw new Error(
        "Use ao menos 12 caracteres, incluindo letras, números e símbolo (máximo 128)."
      );
    }

    const passwordHash = await hashPassword(first);
    const now = new Date();
    await db.transaction(async tx => {
      const [currentRequest] = await tx
        .select()
        .from(emailAccessRequests)
        .where(eq(emailAccessRequests.id, request.id))
        .limit(1)
        .for("update");
      if (
        !currentRequest ||
        currentRequest.status !== "approved" ||
        currentRequest.grantedRoleId !== adminRole.id
      ) {
        throw new Error("A autorização admin mudou durante a operação.");
      }
      if (currentRequest.userId) {
        const [currentAssignment] = await tx
          .select({ userId: userRoles.userId })
          .from(userRoles)
          .innerJoin(roles, eq(userRoles.roleId, roles.id))
          .where(
            and(
              eq(userRoles.userId, currentRequest.userId),
              eq(roles.key, "admin")
            )
          )
          .limit(1)
          .for("update");
        if (!currentAssignment) {
          throw new Error("A função admin não está atribuída no RBAC.");
        }
      }

      await tx
        .update(emailAccessRequests)
        .set({ passwordHash })
        .where(eq(emailAccessRequests.id, currentRequest.id));
      await tx
        .update(authSessions)
        .set({ revokedAt: now })
        .where(
          and(
            eq(authSessions.accessRequestId, currentRequest.id),
            isNull(authSessions.revokedAt)
          )
        );
      await tx.insert(auditLogs).values({
        actorUserId: currentRequest.userId,
        action: "auth.owner_password_reset",
        entityType: "email_access_request",
        entityId: String(currentRequest.id),
        metadata: { source: "owner_cli", sessions_revoked: true },
      });
    });
    console.log(
      "Senha redefinida com segurança; sessões anteriores revogadas."
    );
  } finally {
    await db.$client.end();
  }
}

main().catch(error => {
  console.error(
    "Não foi possível redefinir a senha:",
    error instanceof Error ? error.message : "erro desconhecido"
  );
  process.exitCode = 1;
});
