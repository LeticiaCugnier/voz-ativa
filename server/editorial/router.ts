import { z } from "zod";
import { administratorProcedure, editorialProcedure, publicProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";
import { appendAuditLog, hasAssignedRole } from "../db";
import { generateArticleSuggestions, AI_REVIEW_MODEL } from "./ai-review";
import {
  deleteCategory as deleteCategoryRecord,
  deleteSource as deleteSourceRecord,
  deleteTag as deleteTagRecord,
  getPublicCategoryPage,
  getPublicTagPage,
  listEditorialCatalogForWriter,
  listManagedEditorialCatalog,
  listPublicCategories,
  listPublicTags,
  saveCategory as saveCategoryRecord,
  saveSource as saveSourceRecord,
  saveTag as saveTagRecord,
} from "./catalog";
import { cancelCalendarSchedule, createScheduledDraft, deleteArticle, getDraft, listArticles, saveDraft } from "./repository";
import { cancelSocialPost, listArticleMedia, listSocialPosts, queueSocialPosts, uploadArticleMedia } from "./media-social";
import {
  categoryWriteSchema,
  draftWriteSchema,
  sourceWriteSchema,
  tagWriteSchema,
} from "./validators";
import {
  addReviewComment,
  applyReviewSuggestion,
  archivePublishedArticle,
  cancelScheduledArticle,
  decideReview,
  getEditorialDetail,
  getArticleVersionForAiReview,
  getPublicArticleBySlug,
  getPublicationWorkerStatusForEditorial,
  listPublicArticles,
  listReviewQueue,
  publishApprovedArticle,
  scheduleApprovedArticle,
  submitForReview,
} from "./review";

const articleIdInput = z.object({ articleId: z.number().int().positive() }).strict();
const versionedArticleInput = z
  .object({
    articleId: z.number().int().positive(),
    expectedVersion: z.number().int().positive(),
  })
  .strict();

const articleTextInput = z
  .object({
    articleId: z.number().int().positive().optional(),
    expectedVersion: z.number().int().positive().optional(),
    title: z.string().max(220),
    subtitle: z.string().max(300),
    summary: z.string().max(500),
    body: z.string().max(15_000),
  })
  .strict()
  .refine(
    input =>
      (input.articleId === undefined) === (input.expectedVersion === undefined),
    "Informe artigo e versão juntos para auditar a revisão."
  );

const draftInput = draftWriteSchema;

export const editorialRouter = router({
  list: editorialProcedure.query(({ ctx }) =>
    listArticles({
      userId: ctx.user.id,
      canManage: ctx.editorialPermissionKeys.includes("news.manage"),
    })
  ),
  getDraft: editorialProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(({ ctx, input }) =>
      getDraft({
        id: input.id,
        userId: ctx.user.id,
        canManage: ctx.editorialPermissionKeys.includes("news.manage"),
      })
    ),
  saveDraft: editorialProcedure.input(draftInput).mutation(({ ctx, input }) =>
    saveDraft({
      ...input,
      userId: ctx.user.id,
      canCreate: ctx.editorialPermissionKeys.includes("news.create"),
      canManage: ctx.editorialPermissionKeys.includes("news.manage"),
    })
  ),


  uploadMedia: editorialProcedure.input(z.object({
    articleId: z.number().int().positive(), fileName: z.string().max(255),
    mimeType: z.string().max(120), dataBase64: z.string().max(70_000_000),
    caption: z.string().max(500).nullable().optional(),
  }).strict()).mutation(({ctx,input})=>uploadArticleMedia({...input,userId:ctx.user.id,canManage:ctx.editorialPermissionKeys.includes("news.manage")})),
  listMedia: editorialProcedure.input(articleIdInput).query(({ctx,input})=>listArticleMedia(input.articleId,ctx.user.id,ctx.editorialPermissionKeys.includes("news.manage"))),
  queueSocial: editorialProcedure.input(z.object({
    articleId: z.number().int().positive(),
    platforms: z.array(z.enum(["facebook","instagram"])).min(1),
    caption: z.string().max(2200), scheduledAt: z.string().datetime().nullable().optional(),
  }).strict()).mutation(({ctx,input})=>queueSocialPosts({...input,userId:ctx.user.id,canManage:ctx.editorialPermissionKeys.includes("news.manage")})),
  listSocial: editorialProcedure.input(articleIdInput).query(({ctx,input})=>listSocialPosts(input.articleId,ctx.user.id,ctx.editorialPermissionKeys.includes("news.manage"))),
  cancelSocial: editorialProcedure.input(z.object({id:z.number().int().positive(),articleId:z.number().int().positive()}).strict())
    .mutation(({ctx,input})=>cancelSocialPost(input.id,input.articleId,ctx.user.id,ctx.editorialPermissionKeys.includes("news.manage"))),

  calendarCreate: editorialProcedure
    .input(z.object({
      title: z.string().trim().min(1).max(220),
      scheduledAt: z.string().datetime(),
      imageUrl: z.string().trim().url().max(512)
        .refine(v => /^https?:\/\//i.test(v), "Informe uma URL http ou https.")
        .nullable().optional(),
    }).strict())
    .mutation(({ ctx, input }) => createScheduledDraft({
      title: input.title, scheduledAt: new Date(input.scheduledAt),
      imageUrl: input.imageUrl ?? null, userId: ctx.user.id,
      canCreate: ctx.editorialPermissionKeys.includes("news.create"),
      canManage: ctx.editorialPermissionKeys.includes("news.manage"),
    })),

  deleteArticle: editorialProcedure
    .input(articleIdInput)
    .mutation(async ({ ctx, input }) => deleteArticle({
      articleId: input.articleId, userId: ctx.user.id,
      canDelete: ctx.editorialPermissionKeys.includes("news.manage")
        || ctx.user.role === "admin"
        || await hasAssignedRole(ctx.user, "admin")
        || await hasAssignedRole(ctx.user, "editor"),
    })),

  calendarCancel: editorialProcedure
    .input(articleIdInput)
    .mutation(({ ctx, input }) => cancelCalendarSchedule({
      articleId: input.articleId, userId: ctx.user.id,
      canManage: ctx.editorialPermissionKeys.includes("news.manage"),
    })),

  submitForReview: editorialProcedure
    .input(versionedArticleInput)
    .mutation(({ ctx, input }) =>
      submitForReview({
        ...input,
        actor: {
          userId: ctx.user.id,
          permissionKeys: ctx.editorialPermissionKeys,
        },
      })
    ),

  reviewQueue: editorialProcedure.query(({ ctx }) =>
    listReviewQueue({
      userId: ctx.user.id,
      permissionKeys: ctx.editorialPermissionKeys,
    })
  ),

  reviewDetail: editorialProcedure
    .input(articleIdInput)
    .query(({ ctx, input }) =>
      getEditorialDetail({
        articleId: input.articleId,
        actor: {
          userId: ctx.user.id,
          permissionKeys: ctx.editorialPermissionKeys,
        },
      })
    ),

  addReviewComment: editorialProcedure
    .input(
      z
        .object({
          articleId: z.number().int().positive(),
          body: z.string().trim().min(5).max(4_000),
        })
        .strict()
    )
    .mutation(({ ctx, input }) =>
      addReviewComment({
        ...input,
        actor: {
          userId: ctx.user.id,
          permissionKeys: ctx.editorialPermissionKeys,
        },
      })
    ),

  decideReview: editorialProcedure
    .input(
      z
        .object({
          articleId: z.number().int().positive(),
          expectedVersion: z.number().int().positive(),
          decision: z.enum(["approve", "reject"]),
          justification: z.string().max(4_000).optional(),
        })
        .strict()
    )
    .mutation(({ ctx, input }) =>
      decideReview({
        ...input,
        actor: {
          userId: ctx.user.id,
          permissionKeys: ctx.editorialPermissionKeys,
        },
      })
    ),

  publishApproved: editorialProcedure
    .input(versionedArticleInput)
    .mutation(({ ctx, input }) =>
      publishApprovedArticle({
        ...input,
        actor: {
          userId: ctx.user.id,
          permissionKeys: ctx.editorialPermissionKeys,
        },
      })
    ),

  scheduleApproved: editorialProcedure
    .input(
      z
        .object({
          articleId: z.number().int().positive(),
          expectedVersion: z.number().int().positive(),
          scheduledAt: z.string().datetime(),
        })
        .strict()
    )
    .mutation(({ ctx, input }) =>
      scheduleApprovedArticle({
        articleId: input.articleId,
        expectedVersion: input.expectedVersion,
        scheduledAt: new Date(input.scheduledAt),
        actor: {
          userId: ctx.user.id,
          permissionKeys: ctx.editorialPermissionKeys,
        },
      })
    ),

  cancelSchedule: editorialProcedure
    .input(articleIdInput)
    .mutation(({ ctx, input }) =>
      cancelScheduledArticle({
        articleId: input.articleId,
        actor: {
          userId: ctx.user.id,
          permissionKeys: ctx.editorialPermissionKeys,
        },
      })
    ),

  publicationWorkerStatus: editorialProcedure.query(() =>
    getPublicationWorkerStatusForEditorial()
  ),

  reviewWithAi: editorialProcedure
    .input(articleTextInput)
    .mutation(async ({ ctx, input }) => {
      const actor = {
        userId: ctx.user.id,
        permissionKeys: ctx.editorialPermissionKeys,
      };
      const version = input.articleId
        ? await getArticleVersionForAiReview({
            articleId: input.articleId,
            expectedVersion: input.expectedVersion!,
            actor,
          })
        : null;
      try {
        const result = await generateArticleSuggestions({
          title: input.title,
          subtitle: input.subtitle,
          summary: input.summary,
          body: input.body,
        });
        await appendAuditLog({
          actorUserId: ctx.user.id,
          action: "news.ai_review_completed",
          entityType: input.articleId ? "news_article" : "news_ai_review",
          entityId: input.articleId ? String(input.articleId) : null,
          metadata: { model: result.model, version },
        });
        return result;
      } catch (e) { console.error("[IA]", e);
        await appendAuditLog({
          actorUserId: ctx.user.id,
          action: "news.ai_review_failed",
          entityType: input.articleId ? "news_article" : "news_ai_review",
          entityId: input.articleId ? String(input.articleId) : null,
          metadata: { model: AI_REVIEW_MODEL, version },
        }).catch(() => undefined);
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message:
            "A revisão assistida não foi concluída. O conteúdo original foi mantido; tente novamente mais tarde.",
        });
      }
    }),

  applyReviewSuggestion: editorialProcedure
    .input(z.object({
      articleId: z.number().int().positive(),
      expectedVersion: z.number().int().positive(),
      field: z.enum(["title", "subtitle", "summary", "body"]),
      value: z.string(),
    }).strict())
    .mutation(({ ctx, input }) => applyReviewSuggestion({
      ...input,
      actor: { userId: ctx.user.id, permissionKeys: ctx.editorialPermissionKeys },
    })),

  archivePublished: administratorProcedure
    .input(versionedArticleInput)
    .mutation(({ ctx, input }) => archivePublishedArticle({
      ...input,
      actor: { userId: ctx.user.id, permissionKeys: [] },
    })),

  catalogForEditor: editorialProcedure.query(({ ctx }) => {
    if (
      !ctx.editorialPermissionKeys.includes("news.create") &&
      !ctx.editorialPermissionKeys.includes("news.manage")
    ) {
      throw new TRPCError({ code: "FORBIDDEN", message: "A consulta do catálogo exige permissão editorial." });
    }
    return listEditorialCatalogForWriter();
  }),

  managedCatalog: editorialProcedure.query(({ ctx }) => {
    if (!ctx.editorialPermissionKeys.includes("news.manage")) {
      throw new TRPCError({ code: "FORBIDDEN", message: "A gestão do catálogo exige a permissão news.manage." });
    }
    return listManagedEditorialCatalog();
  }),

  saveCategory: editorialProcedure.input(categoryWriteSchema).mutation(({ ctx, input }) => {
    if (!ctx.editorialPermissionKeys.includes("news.manage")) {
      throw new TRPCError({ code: "FORBIDDEN", message: "A gestão do catálogo exige a permissão news.manage." });
    }
    return saveCategoryRecord({ ...input, actorUserId: ctx.user.id });
  }),
  deleteCategory: editorialProcedure.input(z.object({ id: z.number().int().positive() }).strict()).mutation(({ ctx, input }) => {
    if (!ctx.editorialPermissionKeys.includes("news.manage")) {
      throw new TRPCError({ code: "FORBIDDEN", message: "A gestão do catálogo exige a permissão news.manage." });
    }
    return deleteCategoryRecord({ ...input, actorUserId: ctx.user.id });
  }),
  saveTag: editorialProcedure.input(tagWriteSchema).mutation(({ ctx, input }) => {
    if (!ctx.editorialPermissionKeys.includes("news.manage")) {
      throw new TRPCError({ code: "FORBIDDEN", message: "A gestão do catálogo exige a permissão news.manage." });
    }
    return saveTagRecord({ ...input, actorUserId: ctx.user.id });
  }),
  deleteTag: editorialProcedure.input(z.object({ id: z.number().int().positive() }).strict()).mutation(({ ctx, input }) => {
    if (!ctx.editorialPermissionKeys.includes("news.manage")) {
      throw new TRPCError({ code: "FORBIDDEN", message: "A gestão do catálogo exige a permissão news.manage." });
    }
    return deleteTagRecord({ ...input, actorUserId: ctx.user.id });
  }),
  saveSource: editorialProcedure.input(sourceWriteSchema).mutation(({ ctx, input }) => {
    if (!ctx.editorialPermissionKeys.includes("news.manage")) {
      throw new TRPCError({ code: "FORBIDDEN", message: "A gestão do catálogo exige a permissão news.manage." });
    }
    return saveSourceRecord({
      ...input,
      publishedAt: input.publishedAt ? new Date(input.publishedAt) : null,
      actorUserId: ctx.user.id,
    });
  }),
  deleteSource: editorialProcedure.input(z.object({ id: z.number().int().positive() }).strict()).mutation(({ ctx, input }) => {
    if (!ctx.editorialPermissionKeys.includes("news.manage")) {
      throw new TRPCError({ code: "FORBIDDEN", message: "A gestão do catálogo exige a permissão news.manage." });
    }
    return deleteSourceRecord({ ...input, actorUserId: ctx.user.id });
  }),

  publicCategories: publicProcedure.query(() => listPublicCategories()),
  publicTags: publicProcedure.query(() => listPublicTags()),
  publicCategoryBySlug: publicProcedure
    .input(z.object({ slug: z.string().trim().min(1).max(190) }).strict())
    .query(({ input }) => getPublicCategoryPage(input.slug)),
  publicTagBySlug: publicProcedure
    .input(z.object({ slug: z.string().trim().min(1).max(190) }).strict())
    .query(({ input }) => getPublicTagPage(input.slug)),

  publicList: publicProcedure.query(() => listPublicArticles(8)),

  publicArticleBySlug: publicProcedure
    .input(z.object({ slug: z.string().trim().min(1).max(190) }).strict())
    .query(({ input }) => getPublicArticleBySlug(input.slug)),
});
