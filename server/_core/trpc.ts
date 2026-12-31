import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { isConfiguredOwnerAddress } from "../auth/owner";
import * as db from "../db";
import { ENV } from "./env";
import type { TrpcContext } from "./context";

const t = initTRPC.context<TrpcContext>().create({ transformer: superjson });

export const router = t.router;
export const publicProcedure = t.procedure;

const requireUser = t.middleware(async opts => {
  const { ctx, next } = opts;
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});

export const authenticatedProcedure = t.procedure.use(requireUser);
const requireCompleteProfile = t.middleware(async ({ ctx, next }) => {
  if (ctx.user?.profileUpdateRequired) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Atualize seu nome e telefone para continuar." });
  }
  return next();
});
export const protectedProcedure = authenticatedProcedure.use(requireCompleteProfile);

export function permissionProcedure(permissionKey: string) {
  return protectedProcedure.use(
    t.middleware(async ({ ctx, next }) => {
      const user = ctx.user;
      if (!user) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
      }
      if (!(await db.hasPermission(user, permissionKey))) {
        throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
      }
      return next({ ctx: { ...ctx, user } });
    }),
  );
}

export const editorialProcedure = protectedProcedure.use(
  t.middleware(async ({ ctx, next }) => {
    const user = ctx.user;
    if (!user) {
      throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
    }
    const editorialPermissionKeys = await db.getPermissionsForUser(user);
    if (
      !editorialPermissionKeys.includes("news.create") &&
      !editorialPermissionKeys.includes("news.manage") &&
      !editorialPermissionKeys.includes("news.review")
    ) {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return next({ ctx: { ...ctx, user, editorialPermissionKeys } });
  }),
);

export const adminProcedure = permissionProcedure("admin.access");

export const administratorProcedure = protectedProcedure.use(
  t.middleware(async ({ ctx, next }) => {
    const user = ctx.user;
    if (!user) {
      throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
    }
    if (!(await db.hasAssignedRole(user, "admin"))) {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return next({ ctx: { ...ctx, user } });
  })
);

export const ownerProcedure = protectedProcedure.use(
  t.middleware(async ({ ctx, next }) => {
    const user = ctx.user;
    if (!user) {
      throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
    }
    if (
      !isConfiguredOwnerAddress(user.email, ENV.ownerEmail) ||
      !(await db.hasPermission(user, "admin.access"))
    ) {
      throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return next({ ctx: { ...ctx, user } });
  })
);
