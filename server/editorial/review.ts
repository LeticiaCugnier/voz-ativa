import {
  and,
  asc,
  desc,
  eq,
  lte,
} from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  auditLogs,
  categories,
  mediaAssets,
  newsArticles,
  newsMedia,
  newsReviewNotes,
  newsRevisions,
  newsSchedules,
  newsSources,
  newsTags,
  sources,
  tags,
  users,
} from "../../drizzle/schema";
import { ENV } from "../_core/env";
import { getDb } from "../db";
import {
  EditorialPolicyError,
  transitionEditorialArticle,
  type EditorialAction,
} from "./policy";
import { ensurePublicationWorker, getPublicationWorkerStatus } from "./scheduler";

type Actor = { userId: number; permissionKeys: readonly string[] };
type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

async function requireDb(): Promise<Db> {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Banco de dados indisponível.",
    });
  }
  return db;
}

function requirePermission(actor: Actor, key: string) {
  if (!actor.permissionKeys.includes(key)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Você não tem permissão para esta ação editorial.",
    });
  }
}

function policyActor(actor: Actor) {
  return { userId: actor.userId, permissionKeys: actor.permissionKeys };
}

function applyPolicy(action: EditorialAction, actor: Actor, article: typeof newsArticles.$inferSelect, scheduledAt?: Date) {
  try {
    return transitionEditorialArticle({
      action,
      actor: policyActor(actor),
      article,
      ...(scheduledAt ? { scheduledAt } : {}),
    });
  } catch (error) {
    if (error instanceof EditorialPolicyError) {
      throw new TRPCError({ code: error.code, message: error.message });
    }
    throw error;
  }
}

function assertAffectedRows(result: unknown, message: string) {
  const packet = Array.isArray(result) ? result[0] : result;
  if (
    packet &&
    typeof packet === "object" &&
    "affectedRows" in packet &&
    Number((packet as { affectedRows?: unknown }).affectedRows) === 0
  ) {
    throw new TRPCError({ code: "CONFLICT", message });
  }
}

async function currentRevision(
  tx: Pick<Db, "select">,
  articleId: number,
  version: number
) {
  const [revision] = await tx
    .select({ id: newsRevisions.id, revisionNumber: newsRevisions.revisionNumber })
    .from(newsRevisions)
    .where(
      and(
        eq(newsRevisions.newsArticleId, articleId),
        eq(newsRevisions.revisionNumber, version)
      )
    )
    .limit(1);
  if (!revision) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "Não foi encontrado o snapshot da versão editorial atual.",
    });
  }
  return revision;
}

function canReadPrivateArticle(
  article: Pick<typeof newsArticles.$inferSelect, "createdByUserId">,
  actor: Actor
) {
  return (
    actor.permissionKeys.includes("news.review") ||
    actor.permissionKeys.includes("news.manage") ||
    (article.createdByUserId === actor.userId &&
      actor.permissionKeys.includes("news.create"))
  );
}

export function canReadEditorialReviewHistory(actor: Pick<Actor, "permissionKeys">) {
  return (
    actor.permissionKeys.includes("news.review") ||
    actor.permissionKeys.includes("news.manage")
  );
}

function revisionSnapshot(article: typeof newsArticles.$inferSelect) {
  return {
    title: article.title,
    slug: article.slug,
    subtitle: article.subtitle,
    summary: article.summary,
    body: article.body,
    bylineName: article.bylineName,
    bylineTitle: article.bylineTitle,
  };
}

export async function listReviewQueue(actor: Actor) {
  requirePermission(actor, "news.review");
  const db = await requireDb();
  return db
    .select({
      id: newsArticles.id,
      title: newsArticles.title,
      slug: newsArticles.slug,
      summary: newsArticles.summary,
      bylineName: newsArticles.bylineName,
      submittedAt: newsArticles.submittedAt,
      updatedAt: newsArticles.updatedAt,
      version: newsArticles.version,
      creatorName: users.name,
    })
    .from(newsArticles)
    .leftJoin(users, eq(newsArticles.createdByUserId, users.id))
    .where(eq(newsArticles.status, "review"))
    .orderBy(asc(newsArticles.submittedAt), asc(newsArticles.updatedAt))
    .limit(100);
}

export async function getEditorialDetail(input: {
  articleId: number;
  actor: Actor;
}) {
  if (!canReadEditorialReviewHistory(input.actor)) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Matéria não encontrada." });
  }
  const db = await requireDb();
  const [article] = await db
    .select()
    .from(newsArticles)
    .where(eq(newsArticles.id, input.articleId))
    .limit(1);
  if (!article) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Matéria não encontrada." });
  }

  const [revisions, notes, references, media, events] = await Promise.all([
    db
      .select({
        id: newsRevisions.id,
        revisionNumber: newsRevisions.revisionNumber,
        action: newsRevisions.action,
        changeSummary: newsRevisions.changeSummary,
        snapshot: newsRevisions.snapshot,
        createdAt: newsRevisions.createdAt,
        actorName: users.name,
      })
      .from(newsRevisions)
      .leftJoin(users, eq(newsRevisions.actorUserId, users.id))
      .where(eq(newsRevisions.newsArticleId, article.id))
      .orderBy(desc(newsRevisions.revisionNumber))
      .limit(30),
    db
      .select({
        id: newsReviewNotes.id,
        newsRevisionId: newsReviewNotes.newsRevisionId,
        kind: newsReviewNotes.kind,
        body: newsReviewNotes.body,
        createdAt: newsReviewNotes.createdAt,
        actorUserId: newsReviewNotes.actorUserId,
        actorName: users.name,
        revisionNumber: newsRevisions.revisionNumber,
      })
      .from(newsReviewNotes)
      .innerJoin(newsRevisions, eq(newsReviewNotes.newsRevisionId, newsRevisions.id))
      .leftJoin(users, eq(newsReviewNotes.actorUserId, users.id))
      .where(eq(newsReviewNotes.newsArticleId, article.id))
      .orderBy(asc(newsReviewNotes.createdAt))
      .limit(100),
    db
      .select({
        id: sources.id,
        title: sources.title,
        organization: sources.organization,
        url: sources.url,
        referenceNote: newsSources.referenceNote,
      })
      .from(newsSources)
      .innerJoin(sources, eq(newsSources.sourceId, sources.id))
      .where(eq(newsSources.newsArticleId, article.id)),
    db
      .select({
        id: newsMedia.id,
        role: newsMedia.role,
        sortOrder: newsMedia.sortOrder,
        altText: newsMedia.altText,
        caption: newsMedia.caption,
        objectKey: mediaAssets.objectKey,
        mediaType: mediaAssets.mediaType,
        mimeType: mediaAssets.mimeType,
      })
      .from(newsMedia)
      .innerJoin(mediaAssets, eq(newsMedia.mediaAssetId, mediaAssets.id))
      .where(eq(newsMedia.newsArticleId, article.id))
      .orderBy(asc(newsMedia.sortOrder)),
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        createdAt: auditLogs.createdAt,
        actorName: users.name,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .where(
        and(
          eq(auditLogs.entityType, "news_article"),
          eq(auditLogs.entityId, String(article.id))
        )
      )
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(100),
  ]);

  return { article, revisions, notes, references, media, events };
}

export async function getArticleVersionForAiReview(input: {
  articleId: number;
  expectedVersion: number;
  actor: Actor;
}) {
  const db = await requireDb();
  const [article] = await db
    .select({
      id: newsArticles.id,
      version: newsArticles.version,
      status: newsArticles.status,
      createdByUserId: newsArticles.createdByUserId,
    })
    .from(newsArticles)
    .where(eq(newsArticles.id, input.articleId))
    .limit(1);
  if (!article || !canReadPrivateArticle(article, input.actor)) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Matéria não encontrada." });
  }
  if (article.status === "draft") {
    requirePermission(input.actor, "news.create");
  } else if (article.status === "review") {
    requirePermission(input.actor, "news.review");
  } else {
    throw new TRPCError({ code: "CONFLICT", message: "A revisão assistida está disponível somente para rascunhos e matérias em revisão." });
  }
  if (article.version !== input.expectedVersion) {
    throw new TRPCError({ code: "CONFLICT", message: "A matéria mudou. Atualize antes de solicitar sugestões." });
  }
  return article.version;
}

export async function applyReviewSuggestion(input: {
  articleId: number;
  expectedVersion: number;
  field: "title" | "subtitle" | "summary" | "body";
  value: string;
  actor: Actor;
}) {
  requirePermission(input.actor, "news.review");
  const limits = { title: 220, subtitle: 300, summary: 500, body: 15_000 } as const;
  if (input.value.length > limits[input.field] || ((input.field === "title" || input.field === "body") && !input.value.trim())) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "O valor sugerido está vazio ou excede o limite do campo." });
  }
  const db = await requireDb();
  const now = new Date();
  return db.transaction(async tx => {
    const [article] = await tx.select().from(newsArticles).where(eq(newsArticles.id, input.articleId)).limit(1).for("update");
    if (!article) throw new TRPCError({ code: "NOT_FOUND", message: "Matéria não encontrada." });
    if (article.status !== "review") throw new TRPCError({ code: "CONFLICT", message: "A matéria não está mais em revisão." });
    if (article.version !== input.expectedVersion) throw new TRPCError({ code: "CONFLICT", message: "A matéria mudou. Atualize antes de aplicar a sugestão." });
    const nextVersion = article.version + 1;
    const value = (input.field === "subtitle" || input.field === "summary") && input.value === "" ? null : input.value;
    const result = await tx.update(newsArticles).set({ [input.field]: value, updatedByUserId: input.actor.userId, updatedAt: now, version: nextVersion })
      .where(and(eq(newsArticles.id, article.id), eq(newsArticles.status, "review"), eq(newsArticles.version, input.expectedVersion)));
    assertAffectedRows(result, "A matéria mudou antes da aplicação da sugestão.");
    await tx.insert(newsRevisions).values({ newsArticleId: article.id, revisionNumber: nextVersion, actorUserId: input.actor.userId, action: "review_suggestion_applied", changeSummary: `Sugestão editorial aplicada ao campo ${input.field}.`, snapshot: revisionSnapshot({ ...article, [input.field]: value }) });
    await tx.insert(auditLogs).values({ actorUserId: input.actor.userId, action: "news.review_suggestion_applied", entityType: "news_article", entityId: String(article.id), metadata: { field: input.field, previousVersion: article.version, version: nextVersion, status: "review" } });
    return { id: article.id, version: nextVersion, status: "review" as const };
  });
}

export async function archivePublishedArticle(input: { articleId: number; expectedVersion: number; actor: Actor }) {
  const db = await requireDb();
  const now = new Date();
  return db.transaction(async tx => {
    const [article] = await tx.select().from(newsArticles).where(eq(newsArticles.id, input.articleId)).limit(1).for("update");
    if (!article) throw new TRPCError({ code: "NOT_FOUND", message: "Matéria não encontrada." });
    if (article.status !== "published") throw new TRPCError({ code: "CONFLICT", message: "Somente matérias publicadas podem ser retiradas do portal." });
    if (article.version !== input.expectedVersion) throw new TRPCError({ code: "CONFLICT", message: "A matéria mudou. Atualize antes de arquivar." });
    const nextVersion = article.version + 1;
    const result = await tx.update(newsArticles).set({ status: "archived", archivedAt: now, updatedByUserId: input.actor.userId, updatedAt: now, version: nextVersion })
      .where(and(eq(newsArticles.id, article.id), eq(newsArticles.status, "published"), eq(newsArticles.version, input.expectedVersion)));
    assertAffectedRows(result, "A matéria mudou antes do arquivamento.");
    await tx.insert(newsRevisions).values({ newsArticleId: article.id, revisionNumber: nextVersion, actorUserId: input.actor.userId, action: "archived", changeSummary: "Matéria retirada do portal; histórico preservado.", snapshot: revisionSnapshot(article) });
    await tx.insert(auditLogs).values({ actorUserId: input.actor.userId, action: "news.archived", entityType: "news_article", entityId: String(article.id), metadata: { version: nextVersion, previousVersion: article.version, fromStatus: "published", toStatus: "archived" } });
    return { id: article.id, version: nextVersion, status: "archived" as const };
  });
}

export async function submitForReview(input: {
  articleId: number;
  expectedVersion: number;
  actor: Actor;
}) {
  const db = await requireDb();
  const now = new Date();
  return db.transaction(async tx => {
    const [article] = await tx
      .select()
      .from(newsArticles)
      .where(eq(newsArticles.id, input.articleId))
      .limit(1)
      .for("update");
    if (!article || !canReadPrivateArticle(article, input.actor)) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Rascunho não encontrado." });
    }
    if (article.version !== input.expectedVersion) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "O rascunho mudou. Atualize a página antes de enviar para revisão.",
      });
    }
    if (!article.title.trim() || !article.slug.trim() || !article.body.trim()) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Preencha título, endereço e texto antes de enviar para revisão.",
      });
    }
    const nextStatus = applyPolicy("submitForReview", input.actor, article);
    const nextVersion = article.version + 1;
    const result = await tx
      .update(newsArticles)
      .set({
        status: nextStatus,
        submittedAt: now,
        updatedByUserId: input.actor.userId,
        updatedAt: now,
        version: nextVersion,
      })
      .where(
        and(
          eq(newsArticles.id, article.id),
          eq(newsArticles.status, "draft"),
          eq(newsArticles.version, input.expectedVersion)
        )
    );
    assertAffectedRows(result, "O rascunho mudou antes do envio para revisão.");
    await tx.insert(newsRevisions).values({
      newsArticleId: article.id,
      revisionNumber: nextVersion,
      actorUserId: input.actor.userId,
      action: "submitted_for_review",
      changeSummary: "Matéria enviada para avaliação editorial.",
      snapshot: revisionSnapshot(article),
    });
    await tx.insert(auditLogs).values({
      actorUserId: input.actor.userId,
      action: "news.submitted_for_review",
      entityType: "news_article",
      entityId: String(article.id),
      metadata: {
        version: nextVersion,
        previousVersion: article.version,
        fromStatus: article.status,
        toStatus: nextStatus,
      },
    });
    return { id: article.id, version: nextVersion, status: nextStatus };
  });
}

export async function addReviewComment(input: {
  articleId: number;
  body: string;
  actor: Actor;
}) {
  requirePermission(input.actor, "news.review");
  const db = await requireDb();
  const now = new Date();
  return db.transaction(async tx => {
    const [article] = await tx
      .select()
      .from(newsArticles)
      .where(eq(newsArticles.id, input.articleId))
      .limit(1)
      .for("update");
    if (!article) throw new TRPCError({ code: "NOT_FOUND", message: "Matéria não encontrada." });
    if (article.status !== "review") {
      throw new TRPCError({ code: "CONFLICT", message: "Comentários editoriais só podem ser incluídos durante a revisão." });
    }
    const revision = await currentRevision(tx, article.id, article.version);
    await tx.insert(newsReviewNotes).values({
      newsArticleId: article.id,
      newsRevisionId: revision.id,
      actorUserId: input.actor.userId,
      kind: "comment",
      body: input.body.trim(),
      createdAt: now,
    });
    await tx.insert(auditLogs).values({
      actorUserId: input.actor.userId,
      action: "news.review_commented",
      entityType: "news_article",
      entityId: String(article.id),
      metadata: { version: article.version, revisionId: revision.id },
    });
    return { success: true, revisionNumber: revision.revisionNumber };
  });
}

export async function decideReview(input: {
  articleId: number;
  expectedVersion: number;
  decision: "approve" | "reject";
  justification?: string;
  actor: Actor;
}) {
  requirePermission(input.actor, "news.review");
  if (input.decision === "reject" && (input.justification?.trim().length ?? 0) < 5) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Informe uma justificativa de rejeição com pelo menos 5 caracteres.",
    });
  }
  const db = await requireDb();
  const now = new Date();
  return db.transaction(async tx => {
    const [article] = await tx
      .select()
      .from(newsArticles)
      .where(eq(newsArticles.id, input.articleId))
      .limit(1)
      .for("update");
    if (!article) throw new TRPCError({ code: "NOT_FOUND", message: "Matéria não encontrada." });
    if (article.version !== input.expectedVersion) {
      throw new TRPCError({ code: "CONFLICT", message: "A versão avaliada mudou. Atualize a revisão antes de decidir." });
    }
    const revision = await currentRevision(tx, article.id, article.version);
    const action = input.decision === "approve" ? "approve" : "reject";
    const nextStatus = applyPolicy(action, input.actor, article);
    const nextVersion = article.version + 1;

    if (input.decision === "reject") {
      await tx.insert(newsReviewNotes).values({
        newsArticleId: article.id,
        newsRevisionId: revision.id,
        actorUserId: input.actor.userId,
        kind: "rejection",
        body: input.justification!.trim(),
        createdAt: now,
      });
    }

    const result = await tx
      .update(newsArticles)
      .set({
        status: nextStatus,
        approvedByUserId: input.decision === "approve" ? input.actor.userId : null,
        approvedAt: input.decision === "approve" ? now : null,
        submittedAt: input.decision === "reject" ? null : article.submittedAt,
        updatedByUserId: input.actor.userId,
        updatedAt: now,
        version: nextVersion,
      })
      .where(
        and(
          eq(newsArticles.id, article.id),
          eq(newsArticles.status, "review"),
          eq(newsArticles.version, input.expectedVersion)
        )
    );
    assertAffectedRows(result, "A matéria mudou antes da decisão editorial.");

    await tx.insert(newsRevisions).values({
      newsArticleId: article.id,
      revisionNumber: nextVersion,
      actorUserId: input.actor.userId,
      action: input.decision === "approve" ? "review_approved" : "review_rejected",
      changeSummary:
        input.decision === "approve"
          ? "Matéria aprovada pela revisão editorial."
          : "Matéria devolvida ao rascunho com justificativa editorial.",
      snapshot: revisionSnapshot(article),
    });

    await tx.insert(auditLogs).values({
      actorUserId: input.actor.userId,
      action: input.decision === "approve" ? "news.approved" : "news.rejected",
      entityType: "news_article",
      entityId: String(article.id),
      metadata: {
        version: nextVersion,
        previousVersion: article.version,
        fromStatus: article.status,
        toStatus: nextStatus,
        revisionId: revision.id,
        ...(input.decision === "reject" ? { justificationRecorded: true } : {}),
      },
    });
    return { id: article.id, version: nextVersion, status: nextStatus };
  });
}

export async function publishApprovedArticle(input: {
  articleId: number;
  expectedVersion: number;
  actor: Actor;
}) {
  requirePermission(input.actor, "content.publish");
  const db = await requireDb();
  const now = new Date();
  return db.transaction(async tx => {
    const [article] = await tx
      .select()
      .from(newsArticles)
      .where(eq(newsArticles.id, input.articleId))
      .limit(1)
      .for("update");
    if (!article) throw new TRPCError({ code: "NOT_FOUND", message: "Matéria não encontrada." });
    if (article.version !== input.expectedVersion) {
      throw new TRPCError({ code: "CONFLICT", message: "A matéria mudou. Atualize antes de publicar." });
    }
    const nextStatus = applyPolicy("publish", input.actor, article);
    const nextVersion = article.version + 1;
    const result = await tx
      .update(newsArticles)
      .set({
        status: nextStatus,
        publishedAt: now,
        publishedByUserId: input.actor.userId,
        scheduledAt: null,
        updatedByUserId: input.actor.userId,
        updatedAt: now,
        version: nextVersion,
      })
      .where(
        and(
          eq(newsArticles.id, article.id),
          eq(newsArticles.status, "approved"),
          eq(newsArticles.version, input.expectedVersion)
        )
    );
    assertAffectedRows(result, "A matéria mudou antes da publicação.");
    await tx.insert(newsRevisions).values({
      newsArticleId: article.id,
      revisionNumber: nextVersion,
      actorUserId: input.actor.userId,
      action: "published",
      changeSummary: "Matéria publicada após aprovação editorial.",
      snapshot: revisionSnapshot(article),
    });
    await tx.insert(auditLogs).values({
      actorUserId: input.actor.userId,
      action: "news.published",
      entityType: "news_article",
      entityId: String(article.id),
      metadata: {
        version: nextVersion,
        previousVersion: article.version,
        fromStatus: article.status,
        toStatus: nextStatus,
        publishedAt: now.toISOString(),
      },
    });
    return { id: article.id, version: nextVersion, status: nextStatus, publishedAt: now };
  });
}

export async function scheduleApprovedArticle(input: {
  articleId: number;
  expectedVersion: number;
  scheduledAt: Date;
  actor: Actor;
}) {
  requirePermission(input.actor, "content.publish");
  const db = await requireDb();

  // Validate before any external Heartbeat side effect, then revalidate under
  // lock after provisioning to protect against a concurrent editorial change.
  await db.transaction(async tx => {
    const [article] = await tx
      .select()
      .from(newsArticles)
      .where(eq(newsArticles.id, input.articleId))
      .limit(1)
      .for("update");
    if (!article) throw new TRPCError({ code: "NOT_FOUND", message: "Matéria não encontrada." });
    if (article.version !== input.expectedVersion) {
      throw new TRPCError({ code: "CONFLICT", message: "A matéria mudou. Atualize antes de agendar." });
    }
    applyPolicy("schedule", input.actor, article, input.scheduledAt);
  });

  const worker = ENV.isProduction
    ? await ensurePublicationWorker()
    : await getPublicationWorkerStatus();
  const workerActive = worker.active;
  const now = new Date();
  return db.transaction(async tx => {
    const [article] = await tx
      .select()
      .from(newsArticles)
      .where(eq(newsArticles.id, input.articleId))
      .limit(1)
      .for("update");
    if (!article) throw new TRPCError({ code: "NOT_FOUND", message: "Matéria não encontrada." });
    if (article.version !== input.expectedVersion) {
      throw new TRPCError({ code: "CONFLICT", message: "A matéria mudou. Atualize antes de agendar." });
    }
    const nextStatus = applyPolicy("schedule", input.actor, article, input.scheduledAt);
    const nextVersion = article.version + 1;
    const [existing] = await tx
      .select({ id: newsSchedules.id })
      .from(newsSchedules)
      .where(eq(newsSchedules.newsArticleId, article.id))
      .limit(1)
      .for("update");
    if (existing) {
      await tx
        .update(newsSchedules)
        .set({
          taskUid: null,
          dueAt: input.scheduledAt,
          approvedVersion: nextVersion,
          status: workerActive ? "active" : "pending",
          attemptCount: 0,
          lastAttemptAt: null,
          updatedAt: now,
        })
        .where(eq(newsSchedules.id, existing.id));
    } else {
      await tx.insert(newsSchedules).values({
        newsArticleId: article.id,
        taskUid: null,
        dueAt: input.scheduledAt,
        approvedVersion: nextVersion,
        status: workerActive ? "active" : "pending",
        attemptCount: 0,
      });
    }
    const result = await tx
      .update(newsArticles)
      .set({
        status: nextStatus,
        scheduledAt: input.scheduledAt,
        publishedAt: null,
        publishedByUserId: null,
        updatedByUserId: input.actor.userId,
        updatedAt: now,
        version: nextVersion,
      })
      .where(
        and(
          eq(newsArticles.id, article.id),
          eq(newsArticles.status, "approved"),
          eq(newsArticles.version, input.expectedVersion)
        )
    );
    assertAffectedRows(result, "A matéria mudou antes do agendamento.");
    await tx.insert(newsRevisions).values({
      newsArticleId: article.id,
      revisionNumber: nextVersion,
      actorUserId: input.actor.userId,
      action: "scheduled",
      changeSummary: "Publicação agendada após aprovação editorial.",
      snapshot: revisionSnapshot(article),
    });
    await tx.insert(auditLogs).values({
      actorUserId: input.actor.userId,
      action: "news.scheduled",
      entityType: "news_article",
      entityId: String(article.id),
      metadata: {
        version: nextVersion,
        previousVersion: article.version,
        fromStatus: article.status,
        toStatus: nextStatus,
        scheduledAt: input.scheduledAt.toISOString(),
        workerActive,
      },
    });
    return {
      id: article.id,
      version: nextVersion,
      status: nextStatus,
      scheduledAt: input.scheduledAt,
      workerActive,
    };
  });
}

export async function cancelScheduledArticle(input: {
  articleId: number;
  actor: Actor;
}) {
  requirePermission(input.actor, "content.publish");
  const db = await requireDb();
  const now = new Date();
  return db.transaction(async tx => {
    const [article] = await tx
      .select()
      .from(newsArticles)
      .where(eq(newsArticles.id, input.articleId))
      .limit(1)
      .for("update");
    if (!article) throw new TRPCError({ code: "NOT_FOUND", message: "Agendamento não encontrado." });
    const nextStatus = applyPolicy("cancelSchedule", input.actor, article, now);
    const nextVersion = article.version + 1;
    await tx
      .update(newsSchedules)
      .set({ status: "cancelled", updatedAt: now })
      .where(eq(newsSchedules.newsArticleId, article.id));
    const result = await tx
      .update(newsArticles)
      .set({
        status: nextStatus,
        scheduledAt: null,
        updatedByUserId: input.actor.userId,
        updatedAt: now,
        version: nextVersion,
      })
      .where(
        and(
          eq(newsArticles.id, article.id),
          eq(newsArticles.status, "scheduled")
        )
    );
    assertAffectedRows(result, "O agendamento mudou antes do cancelamento.");
    await tx.insert(newsRevisions).values({
      newsArticleId: article.id,
      revisionNumber: nextVersion,
      actorUserId: input.actor.userId,
      action: "schedule_cancelled",
      changeSummary: "Agendamento cancelado; matéria voltou ao estado aprovado.",
      snapshot: revisionSnapshot(article),
    });
    await tx.insert(auditLogs).values({
      actorUserId: input.actor.userId,
      action: "news.schedule_cancelled",
      entityType: "news_article",
      entityId: String(article.id),
      metadata: {
        version: nextVersion,
        previousVersion: article.version,
        fromStatus: article.status,
        toStatus: nextStatus,
      },
    });
    return { id: article.id, version: nextVersion, status: nextStatus };
  });
}

export async function listPublicArticles(limit = 8) {
  const db = await requireDb();
  const now = new Date();
  return db
    .select({
      id: newsArticles.id,
      slug: newsArticles.slug,
      title: newsArticles.title,
      subtitle: newsArticles.subtitle,
      summary: newsArticles.summary,
      bylineName: newsArticles.bylineName,
      bylineTitle: newsArticles.bylineTitle,
      publishedAt: newsArticles.publishedAt,
      categoryName: categories.name,
      categorySlug: categories.slug,
    })
    .from(newsArticles)
    .leftJoin(categories, eq(newsArticles.categoryId, categories.id))
    .where(
      and(
        eq(newsArticles.status, "published"),
        lte(newsArticles.publishedAt, now)
      )
    )
    .orderBy(desc(newsArticles.publishedAt))
    .limit(Math.max(1, Math.min(limit, 20)));
}

export async function getPublicArticleBySlug(slug: string) {
  const db = await requireDb();
  const now = new Date();
  const [article] = await db
    .select({
      id: newsArticles.id,
      slug: newsArticles.slug,
      title: newsArticles.title,
      subtitle: newsArticles.subtitle,
      summary: newsArticles.summary,
      body: newsArticles.body,
      bylineName: newsArticles.bylineName,
      bylineTitle: newsArticles.bylineTitle,
      publishedAt: newsArticles.publishedAt,
      categoryId: newsArticles.categoryId,
      categoryName: categories.name,
      categorySlug: categories.slug,
    })
    .from(newsArticles)
    .leftJoin(categories, eq(newsArticles.categoryId, categories.id))
    .where(
      and(
        eq(newsArticles.slug, slug),
        eq(newsArticles.status, "published"),
        lte(newsArticles.publishedAt, now)
      )
    )
    .limit(1);
  if (!article) return null;

  const [references, media, articleTags] = await Promise.all([
    db
      .select({
        id: sources.id,
        title: sources.title,
        organization: sources.organization,
        url: sources.url,
        referenceNote: newsSources.referenceNote,
      })
      .from(newsSources)
      .innerJoin(sources, eq(newsSources.sourceId, sources.id))
      .where(eq(newsSources.newsArticleId, article.id)),
    db
      .select({
        id: newsMedia.id,
        role: newsMedia.role,
        sortOrder: newsMedia.sortOrder,
        altText: newsMedia.altText,
        caption: newsMedia.caption,
        objectKey: mediaAssets.objectKey,
        mediaType: mediaAssets.mediaType,
        mimeType: mediaAssets.mimeType,
      })
      .from(newsMedia)
      .innerJoin(mediaAssets, eq(newsMedia.mediaAssetId, mediaAssets.id))
      .where(eq(newsMedia.newsArticleId, article.id))
      .orderBy(asc(newsMedia.sortOrder)),
    db
      .select({ id: tags.id, name: tags.name, slug: tags.slug })
      .from(newsTags)
      .innerJoin(tags, eq(newsTags.tagId, tags.id))
      .where(eq(newsTags.newsArticleId, article.id))
      .orderBy(asc(tags.name)),
  ]);
  return { ...article, references, media, tags: articleTags };
}

export async function getPublicationWorkerStatusForEditorial() {
  return getPublicationWorkerStatus();
}
