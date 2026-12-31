import { and, asc, eq, inArray, lte } from "drizzle-orm";
import type { Request, Response } from "express";
import { TRPCError } from "@trpc/server";
import {
  auditLogs,
  newsArticles,
  newsRevisions,
  newsSchedules,
  newsWorkerSettings,
} from "../../drizzle/schema";
import { sdk } from "../_core/sdk";
import {
  createHeartbeatJob,
  deleteHeartbeatJob,
  listHeartbeatJobs,
  updateHeartbeatJob,
} from "../_core/heartbeat";
import { getDb } from "../db";

const WORKER_ROW_ID = 1;
const WORKER_NAME = "vozativa-news-publish";
const WORKER_PATH = "/api/scheduled/publish-due";
const WORKER_CRON = "0 * * * * *";
const WORKER_DESCRIPTION = "Publica matérias aprovadas do VOZ ATIVA no horário agendado.";
const LEASE_MS = 120_000;

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível." });
  return db;
}

export async function getPublicationWorkerStatus() {
  const db = await requireDb();
  const [row] = await db
    .select({ state: newsWorkerSettings.state, taskUid: newsWorkerSettings.taskUid, lastErrorCode: newsWorkerSettings.lastErrorCode })
    .from(newsWorkerSettings)
    .where(eq(newsWorkerSettings.id, WORKER_ROW_ID))
    .limit(1);
  const state = row?.state ?? "inactive";
  return {
    state,
    active: state === "active" && Boolean(row?.taskUid),
    lastErrorCode: row?.lastErrorCode ?? null,
  };
}

async function claimWorkerProvisioning() {
  const db = await requireDb();
  const now = new Date();
  return db.transaction(async tx => {
    await tx
      .insert(newsWorkerSettings)
      .values({ id: WORKER_ROW_ID, state: "inactive" })
      .onDuplicateKeyUpdate({ set: { id: WORKER_ROW_ID } });
    const [row] = await tx
      .select()
      .from(newsWorkerSettings)
      .where(eq(newsWorkerSettings.id, WORKER_ROW_ID))
      .limit(1)
      .for("update");
    if (!row) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Configuração do agendador indisponível." });
    if (row.state === "active" && row.taskUid) return { ready: true as const, taskUid: row.taskUid };
    if (row.state === "provisioning" && row.leaseUntil && row.leaseUntil.getTime() > now.getTime()) {
      throw new TRPCError({ code: "CONFLICT", message: "A ativação do agendador já está em andamento. Tente novamente em instantes." });
    }
    await tx
      .update(newsWorkerSettings)
      .set({ state: "provisioning", leaseUntil: new Date(now.getTime() + LEASE_MS), lastErrorCode: null, updatedAt: now })
      .where(eq(newsWorkerSettings.id, WORKER_ROW_ID));
    return { ready: false as const, previousTaskUid: row.taskUid ?? null };
  });
}

async function findOrCreateRemoteWorker(): Promise<{ taskUid: string; created: boolean }> {
  const firstPage = await listHeartbeatJobs("", { page: 1, pageSize: 100 });
  const matches = firstPage.jobs.filter(job => job.name === WORKER_NAME);
  if (matches.length > 1) {
    throw new TRPCError({ code: "CONFLICT", message: "Há mais de um worker Heartbeat com o nome reservado da publicação." });
  }
  const existing = matches[0];
  if (existing) {
    await updateHeartbeatJob(
      existing.taskUid,
      {
        cron: WORKER_CRON,
        path: WORKER_PATH,
        method: "POST",
        payload: {},
        description: WORKER_DESCRIPTION,
        enable: true,
      },
      ""
    );
    return { taskUid: existing.taskUid, created: false };
  }

  const created = await createHeartbeatJob(
    {
      name: WORKER_NAME,
      cron: WORKER_CRON,
      path: WORKER_PATH,
      method: "POST",
      payload: {},
      description: WORKER_DESCRIPTION,
    },
    ""
  );
  return { taskUid: created.taskUid, created: true };
}

export async function ensurePublicationWorker(): Promise<{ active: true; taskUid: string }> {
  const db = await requireDb();
  const claim = await claimWorkerProvisioning();
  if (claim.ready) return { active: true, taskUid: claim.taskUid };

  let remoteTaskUid: string | null = null;
  let createdRemotely = false;
  try {
    const remote = await findOrCreateRemoteWorker();
    remoteTaskUid = remote.taskUid;
    createdRemotely = remote.created;
    await db
      .update(newsWorkerSettings)
      .set({ taskUid: remote.taskUid, state: "active", leaseUntil: null, lastErrorCode: null, updatedAt: new Date() })
      .where(eq(newsWorkerSettings.id, WORKER_ROW_ID));
    return { active: true, taskUid: remote.taskUid };
  } catch (error) {
    if (createdRemotely && remoteTaskUid) {
      try {
        await deleteHeartbeatJob(remoteTaskUid, "");
      } catch {
        // Leave the orphaned worker harmless: callback rejects any taskUid not stored in the database.
      }
    }
    const code = error instanceof TRPCError ? error.code.toLowerCase() : "heartbeat_setup_failed";
    await db
      .update(newsWorkerSettings)
      .set({ state: "error", leaseUntil: null, lastErrorCode: code.slice(0, 80), updatedAt: new Date() })
      .where(eq(newsWorkerSettings.id, WORKER_ROW_ID))
      .catch(() => undefined);
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "O agendador não pôde ser ativado. A notícia não foi agendada; tente novamente ou procure a administração.",
      cause: error,
    });
  }
}

async function processDueSchedules(taskUid: string) {
  const db = await requireDb();
  const now = new Date();
  return db.transaction(async tx => {
    const [worker] = await tx
      .select({ taskUid: newsWorkerSettings.taskUid, state: newsWorkerSettings.state })
      .from(newsWorkerSettings)
      .where(eq(newsWorkerSettings.id, WORKER_ROW_ID))
      .limit(1)
      .for("update");
    if (!worker || worker.state !== "active" || worker.taskUid !== taskUid) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Worker Heartbeat não autorizado." });
    }

    const dueRows = await tx
      .select({
        scheduleId: newsSchedules.id,
        articleId: newsArticles.id,
        dueAt: newsSchedules.dueAt,
        approvedVersion: newsSchedules.approvedVersion,
        attemptCount: newsSchedules.attemptCount,
        articleVersion: newsArticles.version,
        articleTitle: newsArticles.title,
        articleSlug: newsArticles.slug,
        articleSubtitle: newsArticles.subtitle,
        articleSummary: newsArticles.summary,
        articleBody: newsArticles.body,
        articleBylineName: newsArticles.bylineName,
        articleBylineTitle: newsArticles.bylineTitle,
      })
      .from(newsSchedules)
      .innerJoin(newsArticles, eq(newsSchedules.newsArticleId, newsArticles.id))
      .where(
        and(
          inArray(newsSchedules.status, ["pending", "active"]),
          lte(newsSchedules.dueAt, now),
          eq(newsArticles.status, "scheduled"),
          lte(newsArticles.scheduledAt, now)
        )
      )
      .orderBy(asc(newsSchedules.dueAt))
      .limit(100)
      .for("update");

    let published = 0;
    let blocked = 0;
    for (const row of dueRows) {
      if (row.articleVersion !== row.approvedVersion) {
        const nextVersion = row.articleVersion + 1;
        await tx
          .update(newsArticles)
          .set({ status: "draft", scheduledAt: null, updatedByUserId: null, updatedAt: now, version: nextVersion })
          .where(
            and(
              eq(newsArticles.id, row.articleId),
              eq(newsArticles.status, "scheduled"),
              eq(newsArticles.version, row.articleVersion)
            )
          );
        await tx
          .update(newsSchedules)
          .set({ status: "failed", attemptCount: row.attemptCount + 1, lastAttemptAt: now, updatedAt: now })
          .where(eq(newsSchedules.id, row.scheduleId));
        await tx.insert(newsRevisions).values({
          newsArticleId: row.articleId,
          revisionNumber: nextVersion,
          actorUserId: null,
          action: "schedule_version_mismatch",
          changeSummary: "Agendamento interrompido porque a versão aprovada mudou.",
          snapshot: {
            title: row.articleTitle,
            slug: row.articleSlug,
            subtitle: row.articleSubtitle,
            summary: row.articleSummary,
            body: row.articleBody,
            bylineName: row.articleBylineName,
            bylineTitle: row.articleBylineTitle,
          },
        });
        await tx.insert(auditLogs).values({
          actorUserId: null,
          action: "news.schedule_version_mismatch",
          entityType: "news_article",
          entityId: String(row.articleId),
          metadata: {
            approvedVersion: row.approvedVersion,
            previousVersion: row.articleVersion,
            version: nextVersion,
            fromStatus: "scheduled",
            toStatus: "draft",
          },
        });
        blocked += 1;
        continue;
      }

      const nextVersion = row.articleVersion + 1;
      const publishResult = await tx
        .update(newsArticles)
        .set({
          status: "published",
          publishedAt: now,
          publishedByUserId: null,
          updatedByUserId: null,
          updatedAt: now,
          version: nextVersion,
        })
        .where(
          and(
            eq(newsArticles.id, row.articleId),
            eq(newsArticles.status, "scheduled"),
            eq(newsArticles.version, row.approvedVersion),
            lte(newsArticles.scheduledAt, now)
          )
        );
      if (affectedRows(publishResult) === 0) continue;
      await tx
        .update(newsSchedules)
        .set({ status: "completed", attemptCount: row.attemptCount + 1, lastAttemptAt: now, updatedAt: now })
        .where(eq(newsSchedules.id, row.scheduleId));
      await tx.insert(newsRevisions).values({
        newsArticleId: row.articleId,
        revisionNumber: nextVersion,
        actorUserId: null,
        action: "scheduled_published",
        changeSummary: "Agendamento executado pelo worker Heartbeat.",
        snapshot: {
          title: row.articleTitle,
          slug: row.articleSlug,
          subtitle: row.articleSubtitle,
          summary: row.articleSummary,
          body: row.articleBody,
          bylineName: row.articleBylineName,
          bylineTitle: row.articleBylineTitle,
        },
      });
      await tx.insert(auditLogs).values({
        actorUserId: null,
        action: "news.scheduled_published",
        entityType: "news_article",
        entityId: String(row.articleId),
        metadata: {
          version: nextVersion,
          previousVersion: row.articleVersion,
          fromStatus: "scheduled",
          toStatus: "published",
          publishedAt: now.toISOString(),
          taskUid,
        },
      });
      published += 1;
    }
    return { published, blocked };
  });
}

function affectedRows(result: unknown) {
  const packet = Array.isArray(result) ? result[0] : result;
  if (!packet || typeof packet !== "object" || !("affectedRows" in packet)) {
    return undefined;
  }
  return Number((packet as { affectedRows?: unknown }).affectedRows);
}

export async function handlePublishDue(req: Request, res: Response) {
  let identity;
  try {
    identity = await sdk.authenticateRequest(req);
  } catch {
    res.status(401).json({ error: "Scheduled task authentication failed." });
    return;
  }
  if (!identity.isCron || !identity.taskUid) {
    res.status(401).json({ error: "A valid scheduled task identity is required." });
    return;
  }

  try {
    const result = await processDueSchedules(identity.taskUid);
    res.setHeader("Cache-Control", "no-store").status(200).json({ ok: true, ...result });
  } catch (error) {
    const status = error instanceof TRPCError && error.code === "FORBIDDEN" ? 403 : 500;
    console.error("[Heartbeat] Scheduled publication callback failed.");
    res.status(status).json({ error: status === 403 ? "Scheduled task is not registered." : "Scheduled publication failed." });
  }
}
