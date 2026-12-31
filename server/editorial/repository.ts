import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { unlink } from "fs/promises";
import path from "path";
import { UPLOADS_DIR } from "./media-social";
import { TRPCError } from "@trpc/server";
import {
  auditLogs,
  categories,
  mediaAssets,
  newsArticles,
  newsMedia,
  newsSchedules,
  newsReviewNotes,
  newsRevisions,
  newsSources,
  newsTags,
  socialPosts,
  sources,
  tags,
} from "../../drizzle/schema";
import { getDb } from "../db";
import type { DraftWriteInput } from "./validators";

export type DraftInput = DraftWriteInput;

export async function listArticles(input: {
  userId: number;
  canManage: boolean;
}) {
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Banco de dados indisponível.",
    });

  const rows = await db
    .select({
      id: newsArticles.id,
      title: newsArticles.title,
      slug: newsArticles.slug,
      status: newsArticles.status,
      bylineName: newsArticles.bylineName,
      createdByUserId: newsArticles.createdByUserId,
      updatedAt: newsArticles.updatedAt,
      scheduledAt: newsArticles.scheduledAt,
      publishedAt: newsArticles.publishedAt,
      version: newsArticles.version,
    })
    .from(newsArticles)
    .where(
      input.canManage
        ? undefined
        : eq(newsArticles.createdByUserId, input.userId)
    )
    .orderBy(desc(newsArticles.updatedAt))
    .limit(100);

  return rows;
}

export async function getDraft(input: {
  id: number;
  userId: number;
  canManage: boolean;
}) {
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Banco de dados indisponível.",
    });
  const [article] = await db
    .select()
    .from(newsArticles)
    .where(eq(newsArticles.id, input.id))
    .limit(1);
  if (
    !article ||
    (!input.canManage && article.createdByUserId !== input.userId)
  ) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Rascunho não encontrado.",
    });
  }
  if (article.status !== "draft") {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Somente rascunhos podem ser editados nesta etapa.",
    });
  }
  const [tagRows, sourceRows] = await Promise.all([
    db
      .select({ tagId: newsTags.tagId })
      .from(newsTags)
      .where(eq(newsTags.newsArticleId, article.id))
      .orderBy(asc(newsTags.tagId)),
    db
      .select({ sourceId: newsSources.sourceId, referenceNote: newsSources.referenceNote })
      .from(newsSources)
      .where(eq(newsSources.newsArticleId, article.id))
      .orderBy(asc(newsSources.sourceId)),
  ]);
  return {
    ...article,
    tagIds: tagRows.map(row => row.tagId),
    sourceReferences: sourceRows,
  };
}

function snapshotOf(input: DraftInput) {
  return {
    title: input.title,
    slug: input.slug,
    subtitle: input.subtitle ?? null,
    summary: input.summary ?? null,
    body: input.body,
    categoryId: input.categoryId ?? null,
    bylineName: input.bylineName ?? null,
    bylineTitle: input.bylineTitle ?? null,
    tagIds: input.tagIds,
    sourceReferences: input.sourceReferences,
  };
}

type EditorialDatabase = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type EditorialTransaction = Parameters<Parameters<EditorialDatabase["transaction"]>[0]>[0];

async function assertDraftReferencesExist(tx: EditorialTransaction, input: DraftInput) {
  if (input.categoryId !== undefined && input.categoryId !== null) {
    const [category] = await tx
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, input.categoryId))
      .limit(1)
      .for("update");
    if (!category) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "A categoria selecionada não existe mais." });
    }
  }
  if (input.tagIds.length > 0) {
    const foundTags = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(inArray(tags.id, input.tagIds))
      .for("update");
    if (foundTags.length !== input.tagIds.length) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Uma ou mais tags selecionadas não existem mais." });
    }
  }
  const sourceIds = input.sourceReferences.map(reference => reference.sourceId);
  if (sourceIds.length > 0) {
    const foundSources = await tx
      .select({ id: sources.id })
      .from(sources)
      .where(inArray(sources.id, sourceIds))
      .for("update");
    if (foundSources.length !== sourceIds.length) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Uma ou mais fontes selecionadas não existem mais." });
    }
  }
}

async function replaceDraftAssociations(
  tx: EditorialTransaction,
  articleId: number,
  input: DraftInput,
) {
  await tx.delete(newsTags).where(eq(newsTags.newsArticleId, articleId));
  if (input.tagIds.length > 0) {
    await tx.insert(newsTags).values(
      input.tagIds.map(tagId => ({ newsArticleId: articleId, tagId })),
    );
  }
  await tx.delete(newsSources).where(eq(newsSources.newsArticleId, articleId));
  if (input.sourceReferences.length > 0) {
    await tx.insert(newsSources).values(
      input.sourceReferences.map(reference => ({
        newsArticleId: articleId,
        sourceId: reference.sourceId,
        referenceNote: reference.referenceNote ?? null,
      })),
    );
  }
}

export function isSlugUniqueConstraintError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 3; depth += 1) {
    if (!current || typeof current !== "object") return false;
    const candidate = current as {
      code?: unknown;
      errno?: unknown;
      message?: unknown;
      sqlMessage?: unknown;
      constraint?: unknown;
      key?: unknown;
      cause?: unknown;
    };
    const isDuplicateKey =
      candidate.code === "ER_DUP_ENTRY" || candidate.errno === 1062;
    const details = [
      candidate.message,
      candidate.sqlMessage,
      candidate.constraint,
      candidate.key,
    ]
      .filter((value): value is string => typeof value === "string")
      .join(" ");
    if (
      isDuplicateKey &&
      /news_articles_slug_unique|slug_unique/i.test(details)
    )
      return true;
    current = candidate.cause;
  }
  return false;
}

export async function saveDraft(
  input: DraftInput & {
    userId: number;
    canCreate: boolean;
    canManage: boolean;
  }
) {
  if (!input.canCreate && !input.canManage) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Você não tem permissão para criar notícias.",
    });
  }
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Banco de dados indisponível.",
    });

  const values = {
    title: input.title.trim(),
    slug: input.slug.trim().toLowerCase(),
    subtitle: input.subtitle?.trim() || null,
    summary: input.summary?.trim() || null,
    body: input.body,
    categoryId: input.categoryId ?? null,
    bylineName: input.bylineName?.trim() || null,
    bylineTitle: input.bylineTitle?.trim() || null,
  };

  try {
    return await db.transaction(async tx => {
      if (input.id !== undefined) {
        const [existing] = await tx
          .select()
          .from(newsArticles)
          .where(eq(newsArticles.id, input.id))
          .limit(1)
          .for("update");
        if (
          !existing ||
          (!input.canManage && existing.createdByUserId !== input.userId)
        ) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Rascunho não encontrado.",
          });
        }
        if (existing.status !== "draft") {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Somente rascunhos podem ser editados nesta etapa.",
          });
        }
        if (
          input.expectedVersion === undefined ||
          input.expectedVersion !== existing.version
        ) {
          throw new TRPCError({
            code: "CONFLICT",
            message:
              "Este rascunho foi alterado em outra sessão. Atualize a página antes de salvar novamente.",
          });
        }

        await assertDraftReferencesExist(tx, input);

        const [slugMatch] = await tx
          .select({ id: newsArticles.id })
          .from(newsArticles)
          .where(eq(newsArticles.slug, values.slug))
          .limit(1);
        if (slugMatch && slugMatch.id !== existing.id) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Este endereço já está sendo usado por outra notícia.",
          });
        }

        const nextVersion = existing.version + 1;
        await replaceDraftAssociations(tx, existing.id, input);
        await tx
          .update(newsArticles)
          .set({
            ...values,
            updatedByUserId: input.userId,
            updatedAt: new Date(),
            version: nextVersion,
          })
          .where(
            and(
              eq(newsArticles.id, existing.id),
              eq(newsArticles.version, existing.version)
            )
          );
        const [saved] = await tx
          .select()
          .from(newsArticles)
          .where(eq(newsArticles.id, existing.id))
          .limit(1);
        if (!saved)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Não foi possível confirmar o rascunho salvo.",
          });

        await tx.insert(newsRevisions).values({
          newsArticleId: saved.id,
          revisionNumber: nextVersion,
          actorUserId: input.userId,
          action: "draft_saved",
          changeSummary: "Conteúdo do rascunho atualizado.",
          snapshot: snapshotOf({
            ...values,
            tagIds: input.tagIds,
            sourceReferences: input.sourceReferences,
          }),
        });
        await tx.insert(auditLogs).values({
          actorUserId: input.userId,
          action: "news.draft_saved",
          entityType: "news_article",
          entityId: String(saved.id),
          metadata: { status: "draft", version: nextVersion },
        });
        return {
          id: saved.id,
          version: saved.version,
          updatedAt: saved.updatedAt,
        };
      }

      const [slugMatch] = await tx
        .select({ id: newsArticles.id })
        .from(newsArticles)
        .where(eq(newsArticles.slug, values.slug))
        .limit(1);
      if (slugMatch) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Este endereço já está sendo usado por outra notícia.",
        });
      }

      await assertDraftReferencesExist(tx, input);

      await tx.insert(newsArticles).values({
        ...values,
        status: "draft",
        authorId: null,
        createdByUserId: input.userId,
        updatedByUserId: input.userId,
        version: 1,
      });
      const [created] = await tx
        .select()
        .from(newsArticles)
        .where(eq(newsArticles.slug, values.slug))
        .limit(1);
      if (!created)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível confirmar o rascunho criado.",
          });

      await replaceDraftAssociations(tx, created.id, input);

      await tx.insert(newsRevisions).values({
        newsArticleId: created.id,
        revisionNumber: 1,
        actorUserId: input.userId,
        action: "draft_created",
        changeSummary: "Rascunho criado na redação.",
        snapshot: snapshotOf({
          ...values,
          tagIds: input.tagIds,
          sourceReferences: input.sourceReferences,
        }),
      });
      await tx.insert(auditLogs).values({
        actorUserId: input.userId,
        action: "news.draft_created",
        entityType: "news_article",
        entityId: String(created.id),
        metadata: { status: "draft", version: 1 },
      });
      return {
        id: created.id,
        version: created.version,
        updatedAt: created.updatedAt,
      };
    });
  } catch (error) {
    if (isSlugUniqueConstraintError(error)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Este endereço já está sendo usado por outra notícia.",
      });
    }
    throw error;
  }
}


function slugifyTitle(title: string) {
  const base = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 150);
  return base || "postagem";
}

/** Cadastro rápido do calendário: rascunho com data programada (não publica). */
export async function createScheduledDraft(input: {
  title: string; scheduledAt: Date; imageUrl?: string | null;
  userId: number; canCreate: boolean; canManage: boolean;
}) {
  if (!input.canCreate && !input.canManage)
    throw new TRPCError({ code: "FORBIDDEN", message: "Você não tem permissão para criar notícias." });
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  const title = input.title.trim();
  const imageUrl = input.imageUrl?.trim() || null;
  return db.transaction(async tx => {
    let slug = slugifyTitle(title);
    for (let i = 2; ; i += 1) {
      const [match] = await tx.select({ id: newsArticles.id }).from(newsArticles)
        .where(eq(newsArticles.slug, slug)).limit(1);
      if (!match) break;
      slug = `${slugifyTitle(title)}-${i}`;
    }
    await tx.insert(newsArticles).values({
      title, slug, body: "Texto a escrever.", status: "draft",
      scheduledAt: input.scheduledAt, authorId: null,
      createdByUserId: input.userId, updatedByUserId: input.userId, version: 1,
    });
    const [created] = await tx.select().from(newsArticles)
      .where(eq(newsArticles.slug, slug)).limit(1);
    if (!created) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível confirmar a postagem criada." });
    if (imageUrl) {
      const [existing] = await tx.select().from(mediaAssets)
        .where(eq(mediaAssets.objectKey, imageUrl)).limit(1);
      let assetId = existing?.id;
      if (!assetId) {
        const ext = imageUrl.split(/[?#]/)[0].split(".").pop()?.toLowerCase();
        const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "gif" ? "image/gif" : "image/jpeg";
        await tx.insert(mediaAssets).values({
          objectKey: imageUrl, mediaType: "image", mimeType: mime,
          sizeBytes: 0, uploadedByUserId: input.userId,
        });
        const [asset] = await tx.select().from(mediaAssets)
          .where(eq(mediaAssets.objectKey, imageUrl)).limit(1);
        assetId = asset?.id;
      }
      if (assetId) await tx.insert(newsMedia).values({
        newsArticleId: created.id, mediaAssetId: assetId, role: "hero", sortOrder: 0, altText: title,
      });
    }
    await tx.insert(newsRevisions).values({
      newsArticleId: created.id, revisionNumber: 1, actorUserId: input.userId,
      action: "draft_created", changeSummary: "Postagem programada criada pelo calendário.",
      snapshot: { title, slug, scheduledAt: input.scheduledAt.toISOString(), imageUrl },
    });
    await tx.insert(auditLogs).values({
      actorUserId: input.userId, action: "news.calendar_draft_created",
      entityType: "news_article", entityId: String(created.id),
      metadata: { status: "draft", scheduledAt: input.scheduledAt.toISOString() },
    });
    return { id: created.id, slug: created.slug, scheduledAt: created.scheduledAt };
  });
}


/** Cancela a programação do calendário (rascunho programado ou agendado aprovado). */
export async function cancelCalendarSchedule(input: {
  articleId: number; userId: number; canManage: boolean;
}) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return db.transaction(async tx => {
    const [article] = await tx.select().from(newsArticles)
      .where(eq(newsArticles.id, input.articleId)).limit(1).for("update");
    if (!article || !article.scheduledAt || !["draft", "scheduled"].includes(article.status))
      throw new TRPCError({ code: "NOT_FOUND", message: "Programação não encontrada." });
    if (!input.canManage && article.createdByUserId !== input.userId)
      throw new TRPCError({ code: "FORBIDDEN", message: "Você não pode cancelar esta programação." });
    if (article.status === "scheduled" && !input.canManage)
      throw new TRPCError({ code: "FORBIDDEN", message: "Cancelar matéria agendada exige gestão editorial." });
    const nextVersion = article.version + 1;
    if (article.status === "scheduled")
      await tx.update(newsSchedules).set({ status: "cancelled", updatedAt: new Date() })
        .where(eq(newsSchedules.newsArticleId, article.id));
    await tx.update(newsArticles).set({
      status: article.status === "scheduled" ? "approved" : "draft",
      scheduledAt: null, updatedByUserId: input.userId,
      updatedAt: new Date(), version: nextVersion,
    }).where(eq(newsArticles.id, article.id));
    await tx.insert(newsRevisions).values({
      newsArticleId: article.id, revisionNumber: nextVersion, actorUserId: input.userId,
      action: "schedule_cancelled", changeSummary: "Programação cancelada pelo calendário.",
      snapshot: { title: article.title, slug: article.slug },
    });
    await tx.insert(auditLogs).values({
      actorUserId: input.userId, action: "news.calendar_schedule_cancelled",
      entityType: "news_article", entityId: String(article.id),
      metadata: { previousStatus: article.status },
    });
    return { id: article.id, cancelled: true };
  });
}


/**
 * Exclui o post de verdade (qualquer status, inclusive publicado).
 * Só administrador/editor (news.manage ou papel admin/editor, checado no router).
 * Limpa fila social, mídias ligadas, tags, fontes, revisões/notas e agendamento.
 * Arquivo em /uploads/ só é apagado se nenhum outro post usar a mesma mídia.
 */
export async function deleteArticle(input: {
  articleId: number; userId: number; canDelete: boolean;
}) {
  if (!input.canDelete)
    throw new TRPCError({ code: "FORBIDDEN", message: "Excluir post exige administrador ou editor." });
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  const orphanFiles = await db.transaction(async tx => {
    const [article] = await tx.select().from(newsArticles)
      .where(eq(newsArticles.id, input.articleId)).limit(1).for("update");
    if (!article)
      throw new TRPCError({ code: "NOT_FOUND", message: "Post não encontrado." });
    const mediaRows = await tx.select({ assetId: newsMedia.mediaAssetId, objectKey: mediaAssets.objectKey })
      .from(newsMedia)
      .innerJoin(mediaAssets, eq(newsMedia.mediaAssetId, mediaAssets.id))
      .where(eq(newsMedia.newsArticleId, article.id));
    const assetIds = [...new Set(mediaRows.map(r => r.assetId))];
    await tx.delete(socialPosts).where(eq(socialPosts.newsArticleId, article.id));
    await tx.delete(newsMedia).where(eq(newsMedia.newsArticleId, article.id));
    await tx.delete(newsTags).where(eq(newsTags.newsArticleId, article.id));
    await tx.delete(newsSources).where(eq(newsSources.newsArticleId, article.id));
    await tx.delete(newsReviewNotes).where(eq(newsReviewNotes.newsArticleId, article.id));
    await tx.delete(newsRevisions).where(eq(newsRevisions.newsArticleId, article.id));
    await tx.delete(newsSchedules).where(eq(newsSchedules.newsArticleId, article.id));
    await tx.delete(newsArticles).where(eq(newsArticles.id, article.id));
    const files: string[] = [];
    for (const assetId of assetIds) {
      const [stillUsed] = await tx.select({ id: newsMedia.id }).from(newsMedia)
        .where(eq(newsMedia.mediaAssetId, assetId)).limit(1);
      const [inSocial] = await tx.select({ id: socialPosts.id }).from(socialPosts)
        .where(eq(socialPosts.mediaAssetId, assetId)).limit(1);
      if (!stillUsed && !inSocial) {
        const key = mediaRows.find(r => r.assetId === assetId)?.objectKey;
        await tx.delete(mediaAssets).where(eq(mediaAssets.id, assetId));
        if (key?.startsWith("/uploads/")) files.push(path.basename(key));
      }
    }
    await tx.insert(auditLogs).values({
      actorUserId: input.userId, action: "news.deleted",
      entityType: "news_article", entityId: String(article.id),
      metadata: { title: article.title, slug: article.slug, previousStatus: article.status },
    });
    return files;
  });
  await Promise.all(orphanFiles.map(name =>
    unlink(path.join(UPLOADS_DIR, name)).catch(() => undefined)));
  return { id: input.articleId, deleted: true };
}
