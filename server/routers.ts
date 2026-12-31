import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { systemRouter } from "./_core/systemRouter";
import {
  administratorProcedure,
  permissionProcedure,
  router,
} from "./_core/trpc";
import * as db from "./db";
import { authRouter } from "./auth/router";
import { editorialRouter } from "./editorial/router";
import {
  getBrevoReadiness,
  sendApprovalNotification,
} from "./email/brevo";

export const appRouter = router({
  system: systemRouter,
  editorial: editorialRouter,
  auth: authRouter,
  admin: router({
    emailNotificationReadiness: administratorProcedure.query(() =>
      getBrevoReadiness()
    ),
    overview: administratorProcedure.query(async ({ ctx }) => {
      const permissions = await db.getPermissionsForUser(ctx.user);
      const [users, roles, recentAudit] = await Promise.all([
        db.listUsersWithRoles(),
        db.listRoles(),
        permissions.includes("audit.read")
          ? db.listRecentAuditLogs(8)
          : Promise.resolve([]),
      ]);
      return {
        signedInAs: ctx.user.name || ctx.user.email || "Equipe editorial",
        canPublish: permissions.includes("content.publish"),
        userCount: users.length,
        roleCount: roles.length,
        recentAudit,
      };
    }),
    listUsers: administratorProcedure.query(() => db.listUsersWithRoles()),
    listRoles: administratorProcedure.query(() => db.listRoles()),
    listAudit: permissionProcedure("audit.read").query(() =>
      db.listRecentAuditLogs(100)
    ),
    assignRole: administratorProcedure
      .input(
        z.object({
          userId: z.number().int().positive(),
          roleKey: z.enum(["admin", "editor", "reporter"]),
        }).strict()
      )
      .mutation(async ({ ctx, input }) => {
        const success = await db.assignRole({
          ...input,
          assignedByUserId: ctx.user.id,
        });
        if (!success) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Não foi possível alterar este papel. A conta principal e o próprio acesso estão protegidos.",
          });
        }
        return { success };
      }),
    revokeRole: administratorProcedure
      .input(
        z.object({
          userId: z.number().int().positive(),
          roleKey: z.enum(["admin", "editor", "reporter"]),
        }).strict()
      )
      .mutation(async ({ ctx, input }) => {
        const success = await db.revokeRole({
          ...input,
          actorUserId: ctx.user.id,
        });
        if (!success) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Não foi possível remover esta função. Não é permitido remover o próprio acesso nem o papel da conta principal.",
          });
        }
        return { success };
      }),
    listAccessRequests: administratorProcedure.query(() => db.listAccessRequests()),
    decideAccessRequest: administratorProcedure
      .input(
        z
          .object({
            requestId: z.number().int().positive(),
            decision: z.enum(["approve", "reject"]),
            ownershipConfirmed: z.boolean().default(false),
            roleKey: z.enum(["admin", "editor", "reporter"]).optional(),
            justification: z.string().trim().max(500).optional(),
          })
          .strict()
          .superRefine((value, ctx) => {
            if (value.decision === "approve" && !value.ownershipConfirmed) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["ownershipConfirmed"],
                message: "Confirme a verificação externa do e-mail.",
              });
            }
            if (value.decision === "approve" && !value.roleKey) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["roleKey"],
                message: "Selecione a função que será concedida.",
              });
            }
            if (
              value.decision === "reject" &&
              (value.justification?.length ?? 0) < 5
            ) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["justification"],
                message: "Informe uma justificativa com pelo menos 5 caracteres.",
              });
            }
          })
      )
      .mutation(async ({ ctx, input }) => {
        const success = await db.decideAccessRequest({
          ...input,
          actorUserId: ctx.user.id,
        });
        if (!success) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "O pedido não existe, já foi analisado ou a função selecionada não pode ser concedida.",
          });
        }
        let notification = null;
        if (input.decision === "approve") {
          try {
            notification = await sendApprovalNotification({
              requestId: input.requestId,
              actorUserId: ctx.user.id,
            });
          } catch {
            notification = { status: "failed" as const, reason: "provider_rejected" as const };
          }
        }
        return { success, notification };
      }),
    deleteUser: administratorProcedure
      .input(z.object({ userId: z.number().int().positive() }).strict())
      .mutation(async ({ ctx, input }) => {
        const success = await db.deleteUserAccount({
          ...input,
          actorUserId: ctx.user.id,
        });
        if (!success) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Esta conta não pode ser removida.",
          });
        }
        return { success };
      }),
  }),
});

export type AppRouter = typeof appRouter;
