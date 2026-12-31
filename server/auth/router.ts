import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { users } from "../../drizzle/schema";
import { getDb } from "../db";
import { getPermissionsForUser, hasAssignedRole } from "../db";
import { isConfiguredOwnerAddress } from "./owner";
import { ENV } from "../_core/env";
import { authenticatedProcedure, protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { completePasswordReset, requestPasswordReset, validatePasswordResetToken, updateOwnProfile, changeOwnPassword, requestOwnEmailChange, confirmOwnEmailChange } from "./account-recovery";
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  meetsPasswordPolicy,
  normalizeEmail,
  verifyPassword,
} from "./password";
import {
  createApprovedSession,
  findAccessRequest,
  insertPendingAccessRequest,
  registerAuthAttempt,
  revokeAuthSession,
} from "./repository";
import {
  clearLocalSessionCookie,
  hashSessionToken,
  newSessionToken,
  setLocalSessionCookie,
} from "./session";

const emailSchema = z.string().trim().email().max(320);
const requestPasswordSchema = z.string().max(128).refine(meetsPasswordPolicy, {
  message:
    "Use uma senha com ao menos 12 caracteres, incluindo letras, números e símbolo.",
});
const loginPasswordSchema = z.string().min(1).max(128);

function requestIp(req: { ip?: string; socket?: { remoteAddress?: string } }) {
  return req.ip || req.socket?.remoteAddress || "unknown";
}

function unauthorized() {
  return new TRPCError({
    code: "UNAUTHORIZED",
    message: "E-mail ou senha inválidos.",
  });
}

export const authRouter = router({
  me: publicProcedure.query(({ ctx }) => ctx.user),

  requestPasswordReset: publicProcedure.input(z.object({email:emailSchema}).strict()).mutation(({ctx,input})=>requestPasswordReset(input.email, requestIp(ctx.req))),
  validatePasswordResetToken: publicProcedure.input(z.object({token:z.string().min(1).max(256)}).strict()).query(({input})=>validatePasswordResetToken(input.token)),
  completePasswordReset: publicProcedure.input(z.object({token:z.string().min(1).max(256),password:requestPasswordSchema}).strict()).mutation(async({input})=>{try{await completePasswordReset(input.token,input.password);return {success:true as const};}catch(e){if(e instanceof Error&&e.message==="INVALID_RESET_TOKEN")throw new TRPCError({code:"BAD_REQUEST",message:"Token inválido ou expirado."});throw e;}}),
  updateProfile: authenticatedProcedure.input(z.object({name:z.string().trim().min(1).max(160),phone:z.string().trim().max(40),reporterSignature:z.string().max(200).nullable(),editorialSignature:z.string().max(200).nullable()}).strict()).mutation(async({ctx,input})=>{try{return await updateOwnProfile(ctx.user!.id,input);}catch(e){if(e instanceof Error&&e.message==="PROFILE_INCOMPLETE")throw new TRPCError({code:"BAD_REQUEST",message:"Informe seu nome e telefone para concluir a atualização obrigatória."});throw e;}}),
  changeOwnPassword: authenticatedProcedure.input(z.object({currentPassword:loginPasswordSchema,newPassword:requestPasswordSchema}).strict()).mutation(async({ctx,input})=>{try{await changeOwnPassword(ctx.user!.id,input.currentPassword,input.newPassword);return {success:true as const,message:"Senha alterada com sucesso."};}catch(e){if(e instanceof Error&&e.message==="BAD_CURRENT_PASSWORD")throw unauthorized();throw e;}}),
  requestEmailChange: authenticatedProcedure.input(z.object({newEmail:emailSchema,currentPassword:loginPasswordSchema}).strict()).mutation(async({ctx,input})=>{try{await requestOwnEmailChange(ctx.user!.id,input.newEmail,input.currentPassword,requestIp(ctx.req));return {success:true as const,message:"Pedido enviado. Confirme a alteração pelo link enviado ao novo endereço."};}catch(e){if(e instanceof Error&&e.message==="BAD_CURRENT_PASSWORD")throw unauthorized();if(e instanceof Error&&e.message==="TOO_MANY_REQUESTS")throw new TRPCError({code:"TOO_MANY_REQUESTS",message:"Muitas tentativas. Aguarde alguns minutos e tente novamente."});throw new TRPCError({code:"BAD_REQUEST",message:"Não foi possível iniciar a alteração do e-mail."});}}),
  confirmEmailChange: publicProcedure.input(z.object({token:z.string().min(1).max(256)}).strict()).mutation(async({input})=>{try{await confirmOwnEmailChange(input.token);return {success:true as const};}catch{throw new TRPCError({code:"BAD_REQUEST",message:"Token inválido ou expirado."});}}),

  access: authenticatedProcedure.query(async ({ ctx }) => {
    const [permissions, isAdmin, isEditor] = await Promise.all([
      getPermissionsForUser(ctx.user),
      hasAssignedRole(ctx.user, "admin"),
      hasAssignedRole(ctx.user, "editor"),
    ]);
    return {
      isConfiguredOwner: isConfiguredOwnerAddress(ctx.user.email, ENV.ownerEmail),
      isAdmin,
      canManageUsers: isAdmin,
      canAccessAdmin: permissions.includes("admin.access"),
      canPublish: permissions.includes("content.publish"),
      canCreateNews: permissions.includes("news.create"),
      canManageNews: permissions.includes("news.manage"),
      isEditor,
      canDeleteNews: permissions.includes("news.manage") || isAdmin || isEditor,
      canReviewNews: permissions.includes("news.review"),
      permissions,
    };
  }),

  requestAccess: publicProcedure
    .input(
      z.object({
        displayName: z.string().trim().min(1).max(160),
        email: emailSchema,
        password: requestPasswordSchema,
      }).strict()
    )
    .mutation(async ({ ctx, input }) => {
      const normalizedEmail = normalizeEmail(input.email);
      const allowed = await registerAuthAttempt({
        email: normalizedEmail,
        ip: requestIp(ctx.req),
        action: "access_request",
      });
      if (!allowed) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message:
            "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
        });
      }

      const passwordHash = await hashPassword(input.password);
      const db = await getDb();
      const [existingUser] = db ? await db.select({id:users.id}).from(users).where(eq(users.email,normalizedEmail)).limit(1) : [];
      const created = existingUser ? null : await insertPendingAccessRequest({
        displayName: input.displayName.trim(),
        normalizedEmail,
        passwordHash,
      });

      return {
        status: "received" as const,
        message:
          created ? "Sua solicitação ficará pendente de aprovação. Nenhum acesso é liberado automaticamente." : "Este endereço já possui conta ou solicitação. Se já possui conta, use a recuperação de senha.",
      };
    }),

  login: publicProcedure
    .input(
      z.object({ email: emailSchema, password: loginPasswordSchema }).strict()
    )
    .mutation(async ({ ctx, input }) => {
      const normalizedEmail = normalizeEmail(input.email);
      const allowed = await registerAuthAttempt({
        email: normalizedEmail,
        ip: requestIp(ctx.req),
        action: "login",
      });
      if (!allowed) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message:
            "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
        });
      }

      const request = await findAccessRequest(normalizedEmail);
      const encodedHash = request?.passwordHash ?? (await DUMMY_PASSWORD_HASH);
      const passwordMatches = await verifyPassword(input.password, encodedHash);
      if (!request || !request.passwordHash || !passwordMatches)
        throw unauthorized();

      if (request.status === "pending") {
        return { status: "pending" as const };
      }
      if (request.status !== "approved") throw unauthorized();

      const token = newSessionToken();
      const session = await createApprovedSession({
        normalizedEmail,
        expectedPasswordHash: request.passwordHash,
        tokenHash: hashSessionToken(token),
      });
      if (!session) throw unauthorized();

      setLocalSessionCookie(ctx.res, token);
      return { status: "authenticated" as const };
    }),

  logout: publicProcedure.mutation(async ({ ctx }) => {
    try {
      if (ctx.sessionId && ctx.user) {
        await revokeAuthSession({
          sessionId: ctx.sessionId,
          userId: ctx.user.id,
        });
      }
    } catch (error) {
      console.error(
        "[Auth] Local session revocation failed:",
        error instanceof Error ? error.message : "unknown error"
      );
    } finally {
      clearLocalSessionCookie(ctx.res);
    }
    return { success: true } as const;
  }),
});
