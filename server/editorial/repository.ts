import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  auditLogs,
  categories,
  newsArticles,
  newsRevisions,
  newsSources,
  newsTags,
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
